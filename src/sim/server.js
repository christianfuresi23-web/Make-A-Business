// Authoritative game simulation. Runs on the host's computer; every client (including the host's own)
// talks to it through messages, so single player and multiplayer share exactly the same code path.
import {
  NET_VERSION, MAX_PLAYERS, START_MONEY, DAY_START_MIN, DAY_END_MIN, DAY_REAL_SECONDS, VAN_COUNTDOWN,
  RIDE_SECONDS, PICKUP_SECONDS, QUOTA, BUSINESS_TYPES, BUSINESS_IDS, BOT_BUSINESS_IDS, DECOR, LEVELS, SHOP_ITEMS,
  PLAYER_BUFFS, LOOT_TABLE, HACK_PACKAGES, HACK_CLIENTS, ARREST_DAYS, CRIME, POLICE, TOKENS_PER_BUSINESSMAN,
  ALARM_COST, BOT_NAMES, NPC_NAMES, COSMETICS, DEFAULT_APPEARANCE, BILL_PERIOD_DAYS, CAR, STUN, MECH, DEAL, CAR_TUNE,
  CAR_MODELS, CAR_TRADE_IN, TAX, XP, LUXURY, UNLOCK, EXHAUST,
} from '../config.js';
import * as E from './economy.js';
import {
  generateCity, findPath, nearestNode, plotToWorld, BIZ, segmentBlocked, collidersNear, resolveCircle,
  insideBusiness,
} from './citygen.js';
import { LOBBY, vanSeat, BAT_RACK } from './lobbylayout.js';
import { JAIL, cellCenter } from './jaillayout.js';
import { JobsMixin } from './jobs.js';
import { HeistMixin, newDark } from './heist.js';
import { TUNE_STATS, normTune, tuneCost, carModel } from './carstats.js';
import { Rng, dist, dist2, clamp, round2 } from '../util.js';
import { poolSize } from '../i18n.js';

export const TICK = 0.1;
const MIN_SPAN = DAY_END_MIN - DAY_START_MIN;

function newToday() {
  return { sales: 0, crime: 0, spent: 0, stolen: 0, served: 0, bills: 0, guard: 0, fines: 0, seized: 0, tokens: 0, taxes: 0, startClock: null, paused: false };
}
function cleanName(s, fallback) {
  const v = String(s || '').replace(/[<>]/g, '').trim().slice(0, 16);
  return v || fallback;
}

export class GameServer {
  constructor({ seed, save = null, saveName = '', onSave = null, dayLength = DAY_REAL_SECONDS } = {}) {
    this.seed = save?.seed ?? seed ?? Math.floor(Math.random() * 1e9);
    this.rng = new Rng(Date.now() ^ this.seed);
    this.city = generateCity(this.seed);
    this.dayLength = dayLength;
    this.onSave = onSave;
    this.saveName = save?.meta?.name || saveName || 'Make A Business';
    this.conns = new Map();
    this.players = new Map();
    this.biz = new Map();
    this.npcs = new Map();
    this.police = [];
    this.cars = new Map();
    this.nextId = 1;
    this.phase = 'lobby';
    this.day = 1;
    this.clock = DAY_START_MIN;
    this.countdown = null;
    this.forced = false;
    this.phaseT = 0;
    this.hostPid = null;
    this.stateDirty = true;
    this.stateT = 0;
    this.rates = {};
    this.rateT = 0;
    this.pedT = 0;
    this.investigateT = 40;
    this.time = 0;
    if (save) this.load(save);
  }

  newId(prefix) { return prefix + (this.nextId++).toString(36); }
  humans() { return [...this.players.values()].filter((p) => !p.bot && p.connected); }
  active() { return [...this.players.values()].filter((p) => (p.connected || p.bot) && !p.eliminated); }
  bizOf(p) { return p?.bizId ? this.biz.get(p.bizId) : null; }
  plotOf(b) { return this.city.plots[b.plot]; }
  type(b) { return BUSINESS_TYPES[b.type]; }

  // ------------------------------------------------------------------ connections
  connect(connId, send, { host = false } = {}) { this.conns.set(connId, { send, pid: null, host }); }

  disconnect(connId) {
    const c = this.conns.get(connId);
    if (!c) return;
    this.conns.delete(connId);
    const p = c.pid && this.players.get(c.pid);
    if (!p) return;
    p.conn = null; p.connected = false; p.inVan = false; p.channel = null;
    if (p.pick) this.actPickStop(p);
    const b = this.bizOf(p);
    if (b) { b.ownerOnline = false; this.kickQueue(b); }
    this.toastAll('toast.left', { n: p.name });
    this.stateDirty = true;
  }

  receive(connId, msg) {
    const c = this.conns.get(connId);
    if (!c || !msg || typeof msg !== 'object') return;
    if (msg.t === 'hello') { this.onHello(connId, c, msg); return; }
    const p = c.pid && this.players.get(c.pid);
    if (!p) return;
    if (msg.t === 'p') {
      if (p.jailT > 0 || (p.inVan && this.phase !== 'lobby') || this.phase === 'pickup' || this.phase === 'ride') return;
      p.x = +msg.x || 0; p.y = +msg.y || 0; p.z = +msg.z || 0; p.ry = +msg.ry || 0; p.anim = msg.a | 0;
      const car = p.inCar && this.cars.get(p.inCar);
      if (car && Array.isArray(msg.car)) {
        const num = (v, d) => (Number.isFinite(+v) ? +v : d);
        car.x = num(msg.car[0], car.x); car.z = num(msg.car[1], car.z); car.ry = num(msg.car[2], 0); car.v = num(msg.car[3], 0);
        car.hp = clamp(num(msg.car[4], car.hp), 0, 100);
        // odometer: what the car really covered (teleports and respawns don't count)
        if (p.car && car.kind === 'car' && Number.isFinite(car.lx)) {
          const moved = dist(car.lx, car.lz, car.x, car.z);
          if (moved < 60) {
            const before = Math.floor((p.car.km || 0) * 20);
            p.car.km = (p.car.km || 0) + moved / 1000;
            if (Math.floor(p.car.km * 20) !== before) p.meDirty = true; // every 50 m
          }
        }
        car.lx = car.x; car.lz = car.z;
        p.x = car.x; p.z = car.z;
      }
      return;
    }
    if (msg.t === 'chat') { this.onChat(p, msg); return; }
    if (msg.t === 'a') this.onAction(p, msg);
  }

  onHello(connId, c, msg) {
    if (msg.v !== NET_VERSION) { c.send({ t: 'reject', reason: 'version' }); return; }
    const prof = msg.profile || {};
    let p = [...this.players.values()].find((x) => !x.bot && x.profileId && x.profileId === prof.id);
    if (p && p.connected) { c.send({ t: 'reject', reason: 'dup' }); return; }
    if (!p) {
      const count = [...this.players.values()].filter((x) => x.connected || x.bot).length;
      if (count >= MAX_PLAYERS) {
        const bot = [...this.players.values()].find((x) => x.bot);
        if (bot) this.removePlayer(bot.id);
        else { c.send({ t: 'reject', reason: 'full' }); return; }
      }
      p = this.makePlayer({ profileId: prof.id });
    }
    p.name = cleanName(prof.name, p.name || 'Player');
    p.app = { ...DEFAULT_APPEARANCE, ...(prof.appearance || p.app || {}) };
    p.conn = connId; p.connected = true; c.pid = p.id;
    if (c.host) { this.hostPid = p.id; p.host = true; }
    const b = this.bizOf(p);
    if (b) b.ownerOnline = true;
    c.send({ t: 'welcome', you: p.id, seed: this.seed, host: this.hostPid, dayLength: this.dayLength, saveName: this.saveName });
    if (p.jailUntil >= this.day && !p.eliminated) {
      // still behind bars after reconnecting
      this.placeInCell(p);
    } else if (this.phase === 'day' || this.phase === 'ride') {
      if (!p.eliminated && !p.bizId) this.assignBusiness(p);
      p.scene = 'city';
      if (this.phase === 'day') {
        this.placeAtBusiness(p);
        this.spawnCarFor(p);
        if (p.today.startClock == null) p.today.startClock = this.clock;
        for (const n of this.npcs.values()) c.send(this.npcAddMsg(n));
        this.refreshOffers(p);
      }
    } else {
      p.scene = 'lobby';
      this.placeInLobby(p);
    }
    if (p.eliminated) this.sendTo(p, { t: 'eliminated', resume: true });
    this.toastAll('toast.joined', { n: p.name });
    this.stateDirty = true; p.meDirty = true;
  }

  makePlayer({ profileId = null, bot = false, name = '', app = null }) {
    const p = {
      id: this.newId('P'), profileId, name, app: app || { ...DEFAULT_APPEARANCE }, bot, host: false,
      conn: null, connected: false, money: START_MONEY, bizId: null, eliminated: false, choseNew: false,
      inVan: false, scene: 'lobby', x: 0, y: 0, z: 0, ry: 0, anim: 0,
      wanted: 0, escapeT: 0, crimeDays: 0, loot: 0, hasPackage: false, contract: null, offers: [], offerT: 60,
      channel: null, buffs: {}, lawyerShield: false, maskDay: 0, shoesDay: 0, today: newToday(), boughtFrom: [],
      jailT: 0, cont: false, meDirty: true, meT: 0, tokens: 0, debt: 0, pendingElim: null, elimReason: null,
      car: null, inCar: null, stunUntil: 0, grabbedBy: null, grabbing: null, grabT: 0, bat: false, swingT: 0, jailUntil: 0, chatT: 0, cell: 0,
      dark: newDark(), pick: null, house: null,
      botKind: bot ? this.rng.float(0.45, 0.95) : 0, botDelay: bot ? this.rng.float(2.2, 4.2) : 0,
    };
    this.players.set(p.id, p);
    return p;
  }

  addBot() {
    const count = [...this.players.values()].filter((x) => x.connected || x.bot).length;
    if (count >= MAX_PLAYERS) return;
    const used = new Set([...this.players.values()].map((p) => p.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || `Bot${this.nextId}`;
    const p = this.makePlayer({ bot: true, name, app: this.randomAppearance() });
    p.inVan = true; p.scene = 'lobby';
    this.placeInLobby(p);
    if (this.phase === 'day') { this.assignBusiness(p); p.scene = 'city'; this.placeAtBusiness(p); }
    this.stateDirty = true;
    return p;
  }

  removePlayer(pid) {
    const p = this.players.get(pid);
    if (!p) return;
    const b = this.bizOf(p);
    if (b) this.removeBusiness(b);
    this.players.delete(pid);
    this.stateDirty = true;
  }

  randomAppearance() {
    const r = this.rng;
    const free = (list) => list.filter((x) => !x.cost).map((x) => x.id);
    return {
      skin: r.pick(COSMETICS.skin), hair: r.pick(free(COSMETICS.hair)), hairColor: r.pick(COSMETICS.hairColor),
      hat: r.chance(0.5) ? 'none' : r.pick(free(COSMETICS.hat)), glasses: r.chance(0.6) ? 'none' : r.pick(free(COSMETICS.glasses)),
      top: r.pick(free(COSMETICS.top)), topColor: r.pick(COSMETICS.topColor), bottom: r.pick(free(COSMETICS.bottom)),
      bottomColor: r.pick(COSMETICS.bottomColor), shoes: r.pick(COSMETICS.shoes), acc: r.chance(0.6) ? 'none' : r.pick(free(COSMETICS.acc)),
    };
  }

  // ------------------------------------------------------------------ messaging
  sendTo(p, msg) {
    if (!p?.conn) return;
    const c = this.conns.get(p.conn);
    if (c) c.send(msg);
  }
  broadcast(msg) { for (const c of this.conns.values()) c.send(msg); }
  toast(p, key, params = {}, kind = 'info') { this.sendTo(p, { t: 'ev', k: 'toast', key, params, kind }); }
  toastAll(key, params = {}, kind = 'info') { this.broadcast({ t: 'ev', k: 'toast', key, params, kind }); }
  sfx(p, s) { this.sendTo(p, { t: 'ev', k: 'sfx', s }); }

  // ------------------------------------------------------------------ actions
  onAction(p, msg) {
    const k = msg.k;
    const isHost = p.id === this.hostPid;
    const b = this.bizOf(p);
    // upgrades can go to the branch instead of the main shop
    const site = msg.site === 'branch' && b?.branchId ? this.biz.get(b.branchId) || b : b;
    // in a cell you can only wait (and chat)
    if (p.scene === 'jail' && !['app', 'newBiz', 'continue'].includes(k)) return;
    if (this.time < p.stunUntil && ['chStart', 'answer', 'deposit', 'carIn', 'swing', 'grab', 'takeBat'].includes(k)) return;
    switch (k) {
      case 'buyCar': this.actBuyCar(p, msg.color, msg.model); break;
      case 'receipts': if (b) { b.receipts = !!msg.on; p.meDirty = true; } break;
      case 'luxury': {
        if (!b || b.luxury || E.xpLevel(b.xp).level < LUXURY.level || !['shop', 'taxi'].includes(this.type(b).kind)) return;
        if (!this.spend(p, LUXURY.cost)) return;
        b.luxury = true;
        this.afterUpgrade(p, b, 'toast.luxury');
        break;
      }
      case 'carIn': this.actCarIn(p, msg.id); break;
      case 'carOut': this.actCarOut(p, msg); break;
      case 'repairCar': this.actRepairCar(p); break;
      case 'tuneCar': this.actTuneCar(p, msg.stat); break;
      case 'paintCar': this.actPaintCar(p, msg.color); break;
      case 'unlockCar': this.actUnlockCar(p); break;
      case 'exhaust': {
        const lvl = msg.level === 2 ? 2 : 1;
        if (!p.car || (p.car.exhaust || 0) >= lvl) return;
        if (!this.spend(p, EXHAUST.cost[lvl])) return;
        p.car.exhaust = lvl;
        this.toast(p, lvl === 2 ? 'toast.exhaustFull' : 'toast.exhaustMuffler', {}, 'good');
        this.sfx(p, 'upgrade');
        p.meDirty = true;
        break;
      }
      case 'takeBat': this.actTakeBat(p); break;
      case 'swing': this.actSwing(p); break;
      case 'grab': this.actGrab(p, msg.target); break;
      case 'grabStop': this.releaseGrab(p); break;
      case 'takeOrder': this.actTakeOrder(p); break;
      case 'deliverOrder': this.actDeliverOrder(p); break;
      case 'taxiPick': this.actTaxiPick(p, msg.ride); break;
      case 'taxiDrop': this.actTaxiDrop(p); break;
      case 'buyBranch': this.actBuyBranch(p, +msg.plot); break;
      case 'closeBranch': this.actCloseBranch(p); break;
      case 'floor2': this.actFloor2(p, site); break;
      case 'van':
        if (this.phase === 'lobby' && !p.eliminated) { p.inVan = !!msg.in; this.stateDirty = true; }
        break;
      case 'start':
        if (isHost && this.phase === 'lobby') {
          for (const x of this.active()) x.inVan = true;
          this.forced = true; this.countdown = Math.min(this.countdown ?? 3, 3); this.stateDirty = true;
        }
        break;
      case 'addBot': if (isHost && this.phase === 'lobby') this.addBot(); break;
      case 'removeBot':
        if (isHost && this.phase === 'lobby') {
          const bots = [...this.players.values()].filter((x) => x.bot);
          if (bots.length) this.removePlayer(bots[bots.length - 1].id);
        }
        break;
      case 'app':
        p.app = { ...DEFAULT_APPEARANCE, ...(msg.app || {}) };
        if (msg.name) p.name = cleanName(msg.name, p.name);
        this.stateDirty = true;
        break;
      case 'answer': this.actAnswer(p, msg); break;
      case 'deposit': this.actDeposit(p); break;
      case 'buyFrom': this.actBuyFrom(p, msg.biz); break;
      case 'level': {
        if (!site) return;
        const cost = E.nextLevelCost(site.level);
        if (cost == null) return;
        if (!this.spend(p, cost)) return;
        site.level++;
        this.afterUpgrade(p, site);
        break;
      }
      case 'decor': {
        const d = DECOR.find((x) => x.id === msg.id);
        if (!site || !d || site.decor.includes(d.id)) return;
        if (!this.spend(p, d.cost)) return;
        site.decor.push(d.id);
        this.afterUpgrade(p, site);
        break;
      }
      case 'hire':
        if (!b || !['shop', 'taxi'].includes(this.type(b).kind)) return;
        if (msg.role === 'cashier') { b.cashier = true; this.toast(p, 'toast.cashierHired', {}, 'good'); }
        if (msg.role === 'guard') { site.guard = true; this.toast(p, 'toast.guardHired', {}, 'good'); }
        if (msg.role === 'courier') {
          if (this.type(b).kind !== 'shop' || b.type === 'mechanic') return;
          if (this.type(b).illegal) { this.toast(p, 'toast.courierIllegal', {}, 'bad'); return; }
          b.courier = true; this.toast(p, 'toast.courierHired', {}, 'good');
        }
        this.stateDirty = true; p.meDirty = true;
        break;
      case 'fire':
        if (!b) return;
        if (msg.role === 'cashier') b.cashier = false;
        if (msg.role === 'guard') site.guard = false;
        if (msg.role === 'courier') b.courier = false;
        this.stateDirty = true; p.meDirty = true;
        break;
      case 'alarm':
        if (!site || site.alarm) return;
        if (!this.spend(p, ALARM_COST)) return;
        site.alarm = true;
        this.afterUpgrade(p, site);
        break;
      case 'price':
        if (!b) return;
        b.priceMult = E.clampPrice(+msg.m || 1, b.luxury);
        this.stateDirty = true; p.meDirty = true;
        break;
      case 'use': this.actUse(p, msg.item); break;
      case 'chStart': this.actChannelStart(p, msg); break;
      case 'chStop': this.cancelChannel(p); break;
      case 'stopThief': this.actStopThief(p); break;
      case 'accept': {
        if (p.contract) return;
        const o = p.offers.find((x) => x.id === msg.id);
        if (!o) return;
        p.offers = p.offers.filter((x) => x.id !== msg.id);
        p.contract = { ...o, hacked: false };
        p.meDirty = true;
        break;
      }
      case 'abandon':
        if (p.pick) this.actPickStop(p);
        if (p.scene === 'house') this.leaveHouse(p);
        p.contract = null; p.hasPackage = false; p.meDirty = true;
        break;
      case 'acceptBig':
        if (p.contract || !p.bigOffer || p.eliminated) return;
        p.contract = { ...p.bigOffer, hacked: false }; p.bigOffer = null; p.meDirty = true;
        break;
      case 'deliver': this.actDeliver(p); break;
      case 'darkBuy': this.actDarkBuy(p, msg.item); break;
      case 'darkToggle': this.actDarkToggle(p, msg.on); break;
      case 'pickStart': this.actPickStart(p); break;
      case 'pickPin': this.actPickPin(p, !!msg.ok); break;
      case 'pickStop': this.actPickStop(p); break;
      case 'houseEnter': this.actHouseEnter(p); break;
      case 'houseExit': this.actHouseExit(p); break;
      case 'loot': this.actLoot(p); break;
      case 'continue': p.cont = true; break;
      case 'newBiz': this.actNewBusiness(p); break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ chat
  onChat(p, msg) {
    const text = String(msg.text || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
    if (!text || this.time < p.chatT) return;
    p.chatT = this.time + 0.7;
    this.broadcast({ t: 'chat', id: p.id, n: p.name, x: text });
  }

  // ------------------------------------------------------------------ cars
  /** Buys a car model; the old one is traded in (the tuning parts move to the new car). */
  actBuyCar(p, color, modelId) {
    const m = CAR_MODELS.find((x) => x.id === modelId) || CAR_MODELS[0];
    if (p.car && (p.car.model || 'city') === m.id) { this.toast(p, 'toast.carOwned', {}, 'info'); return; }
    const tradeIn = p.car ? Math.round(carModel(p.car.model).price * CAR_TRADE_IN) : 0;
    const net = m.price - tradeIn;
    if (net > 0 && !this.spend(p, net)) return;
    if (net < 0) p.money -= net;
    const first = !p.car;
    const col = CAR.colors.includes(color) ? color : p.car?.color || CAR.colors[0];
    p.car = { color: col, tune: normTune(p.car?.tune), model: m.id, unlocked: !!p.car?.unlocked, exhaust: p.car?.exhaust || 0, km: 0 };
    const parked = this.carOf(p);
    if (parked && parked.kind === 'car') { parked.model = m.id; parked.color = col; parked.hp = 100; }
    p.carHp = 100;
    this.toast(p, first ? 'toast.carBought' : 'toast.carSwapped', { m: `#carm.${m.id}` }, 'good');
    this.sfx(p, 'upgrade');
    if (this.phase === 'day' && p.scene === 'city') this.spawnCarFor(p);
    this.stateDirty = true; p.meDirty = true;
  }

  /** One more level of speed, acceleration, brakes or drift (bought from the Garage app). */
  actTuneCar(p, stat) {
    if (!p.car || !TUNE_STATS.includes(stat)) return;
    p.car.tune = normTune(p.car.tune);
    const lvl = p.car.tune[stat];
    const cost = tuneCost(lvl);
    if (cost == null) return;
    if (!this.spend(p, cost)) return;
    p.car.tune[stat] = lvl + 1;
    this.toast(p, 'toast.tuned', { s: `#tune.${stat}`, n: lvl + 1 }, 'good');
    this.sfx(p, 'upgrade');
    this.stateDirty = true; p.meDirty = true;
  }

  /** The mechanic unlocks the speed limiter: at the city garage, or at a mechanic's shop (who gets paid). */
  actUnlockCar(p) {
    if (!p.car || p.car.unlocked || p.scene !== 'city') return;
    const g = this.city.garage;
    let mech = null;
    for (const b of this.biz.values()) {
      if (b.type !== 'mechanic' || b.ownerId === p.id || !E.isOpen(b, this.day)) continue;
      const [lx, lz] = plotToWorld(this.plotOf(b), ...BIZ.lotFront);
      if (dist(p.x, p.z, lx, lz) <= UNLOCK.range) { mech = b; break; }
    }
    if (!mech && dist(p.x, p.z, g.x, g.z) > UNLOCK.range) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    if (!this.spend(p, UNLOCK.cost)) return;
    p.car.unlocked = true;
    if (mech) {
      const owner = this.players.get(mech.ownerId);
      mech.register += this.sale(mech, UNLOCK.cost, 40);
      if (owner) { this.toast(owner, 'toast.unlockSold', { n: p.name, v: UNLOCK.cost }, 'good'); this.sfx(owner, 'cash'); }
    }
    this.toast(p, 'toast.unlocked', { v: (p.car.model === 'hyper' ? UNLOCK.hyperKmh : UNLOCK.kmh) }, 'good');
    this.sfx(p, 'upgrade');
    this.stateDirty = true; p.meDirty = true;
  }

  actPaintCar(p, color) {
    if (!p.car || !CAR.colors.includes(color) || p.car.color === color) return;
    if (!this.spend(p, CAR_TUNE.paint)) return;
    p.car.color = color;
    const c = this.carOf(p);
    if (c && c.kind === 'car') c.color = color;
    this.toast(p, 'toast.painted', {}, 'good');
    this.stateDirty = true; p.meDirty = true;
  }

  /** Parks the player's car (or the taxi) beside their shop. */
  spawnCarFor(p) {
    const b = this.bizOf(p);
    const taxi = b?.type === 'taxi';
    if (!p.car && !taxi) return null;
    for (const c of this.cars.values()) if (c.ownerId === p.id) return c;
    let x, z, ry;
    if (b) {
      const plot = this.plotOf(b);
      [x, z] = plotToWorld(plot, ...CAR.parkLocal);
      ry = plot.rot;
    } else { x = p.x + 3; z = p.z; ry = 0; }
    const car = { id: this.newId('V'), ownerId: p.id, color: taxi ? '#ffcc00' : p.car.color, kind: taxi ? 'taxi' : 'car', model: p.car?.model || 'city', x, z, ry, v: 0, hp: p.carHp ?? 100, driver: null };
    this.cars.set(car.id, car);
    this.stateDirty = true;
    return car;
  }

  carOf(p) { for (const c of this.cars.values()) if (c.ownerId === p.id) return c; return null; }

  actCarIn(p, id) {
    const car = this.cars.get(id);
    if (!car || car.driver || p.inCar || p.scene !== 'city' || p.jailT > 0 || p.grabbedBy) return;
    if (car.ownerId !== p.id) { this.toast(p, 'toast.notYourCar', {}, 'bad'); return; }
    if (dist(p.x, p.z, car.x, car.z) > 4.2) return;
    if (car.hp <= 0) { this.toast(p, 'toast.carBroken', {}, 'bad'); return; }
    this.cancelChannel(p);
    car.driver = p.id; p.inCar = car.id;
    this.stateDirty = true; p.meDirty = true;
  }

  actCarOut(p, msg = {}) {
    const car = p.inCar && this.cars.get(p.inCar);
    p.inCar = null;
    if (car) {
      car.driver = null; car.v = 0;
      if (Number.isFinite(+msg.x) && Number.isFinite(+msg.z)) { p.x = +msg.x; p.z = +msg.z; }
    }
    this.stateDirty = true; p.meDirty = true;
  }

  /** The tow truck: repairs your car wherever it is (a mechanic in town does it cheaper). */
  actRepairCar(p) {
    const car = this.carOf(p);
    if (!car || car.hp >= 100) return;
    if (!this.spend(p, CAR.repairCost)) return;
    car.hp = 100;
    this.toast(p, 'toast.carRepaired', {}, 'good');
    this.stateDirty = true;
  }

  // ------------------------------------------------------------------ lobby bats, stun and grab
  actTakeBat(p) {
    if (this.phase !== 'lobby' || p.scene !== 'lobby') return;
    if (!p.bat && dist(p.x, p.z, BAT_RACK.x, BAT_RACK.z) > 3.2) return;
    p.bat = !p.bat;
    this.sfx(p, p.bat ? 'click' : 'door');
    this.stateDirty = true; p.meDirty = true;
  }

  actSwing(p) {
    if (!p.bat || p.scene !== 'lobby' || this.time < p.swingT) return;
    p.swingT = this.time + STUN.batCooldown;
    const fx = Math.sin(p.ry), fz = Math.cos(p.ry);
    let hit = null, best = STUN.batRange;
    for (const o of this.players.values()) {
      if (o === p || o.scene !== 'lobby' || !(o.connected || o.bot)) continue;
      const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d > best || d < 0.01) continue;
      if ((dx * fx + dz * fz) / d < 0.45) continue; // must be in front
      hit = o; best = d;
    }
    this.broadcast({ t: 'ev', k: 'swing', a: p.id, b: hit?.id || null });
    if (hit) this.stun(hit, STUN.seconds);
  }

  stun(p, sec) {
    p.stunUntil = Math.max(p.stunUntil, this.time + sec);
    this.cancelChannel(p);
    p.meDirty = true; this.stateDirty = true;
  }

  actGrab(p, targetId) {
    const t = this.players.get(targetId);
    if (!t || t === p || p.grabbing || p.grabbedBy || p.inCar) return;
    if (this.time >= t.stunUntil || t.grabbedBy || t.scene !== p.scene) return;
    if (dist(p.x, p.z, t.x, t.z) > STUN.grabRange) return;
    t.grabbedBy = p.id; p.grabbing = t.id; p.grabT = 0;
    this.sfx(p, 'click');
    this.stateDirty = true; p.meDirty = true; t.meDirty = true;
  }

  releaseGrab(p) {
    const t = p.grabbing && this.players.get(p.grabbing);
    if (t && t.grabbedBy === p.id) { t.grabbedBy = null; t.meDirty = true; }
    p.grabbing = null; p.grabT = 0;
    this.stateDirty = true; p.meDirty = true;
  }

  updateGrabs(dt) {
    for (const p of this.players.values()) {
      if (!p.grabbing) continue;
      p.grabT += dt;
      const t = this.players.get(p.grabbing);
      if (!t || p.grabT > STUN.grabMax || t.scene !== p.scene || !(p.connected || p.bot) || dist(p.x, p.z, t.x, t.z) > 4.5) this.releaseGrab(p);
    }
  }

  /** A legal sale: 24% tax with a receipt, none without (it counts for a tax check). Earns XP. Returns what you keep. */
  sale(b, gross, xp = XP.sale) {
    const main = (b?.branchOf && this.biz.get(b.branchOf)) || b;
    const owner = main && this.players.get(main.ownerId);
    let net = gross;
    if (main && main.receipts !== false) {
      const tax = Math.round(gross * TAX.rate);
      net = gross - tax;
      if (owner) owner.today.taxes = (owner.today.taxes || 0) + tax;
    } else if (main) main.unprinted = (main.unprinted || 0) + 1;
    if (owner) owner.today.sales += net;
    if (main) this.addXp(main, xp);
    return net;
  }

  addXp(b, n) {
    const before = E.xpLevel(b.xp).level;
    b.xp = (b.xp || 0) + n;
    const after = E.xpLevel(b.xp).level;
    const owner = this.players.get(b.ownerId);
    if (owner) owner.meDirty = true;
    if (after <= before) return;
    this.stateDirty = true;
    if (!owner || owner.bot) return;
    this.toast(owner, 'toast.levelUp', { n: after }, 'gold');
    if (after >= LUXURY.level && before < LUXURY.level) this.toast(owner, 'toast.luxuryUnlocked', {}, 'gold');
    this.sfx(owner, 'upgrade');
  }

  spend(p, cost) {
    if (p.money < cost) { this.toast(p, 'toast.noMoney', {}, 'bad'); this.sfx(p, 'error'); return false; }
    p.money -= cost;
    p.today.spent += cost;
    p.meDirty = true;
    return true;
  }
  afterUpgrade(p, b, key = 'toast.upgraded') {
    this.toast(p, key, {}, 'good');
    this.sfx(p, 'upgrade');
    this.stateDirty = true; p.meDirty = true;
    this.broadcast({ t: 'ev', k: 'upgrade', biz: b.id });
  }

  frontCustomer(b) {
    const id = b.queue[0];
    const n = id && this.npcs.get(id);
    return n && n.state === 'counter' ? n : null;
  }

  actAnswer(p, msg) {
    const b = this.bizOf(p);
    if (!b || this.phase !== 'day') return;
    const n = this.frontCustomer(b);
    if (!n || n.id !== msg.npc) return;
    const [rx, rz] = plotToWorld(this.plotOf(b), ...BIZ.register);
    if (dist(p.x, p.z, rx, rz) > 6.5) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    const tone = ['kind', 'neutral', 'rude'].includes(msg.tone) ? msg.tone : 'neutral';
    this.serve(b, n, tone);
  }

  actDeposit(p) {
    const main = this.bizOf(p);
    if (!main) return;
    const sites = [main, main.branchId && this.biz.get(main.branchId)].filter(Boolean);
    const b = sites.find((s) => { const [rx, rz] = plotToWorld(this.plotOf(s), ...BIZ.register); return dist(p.x, p.z, rx, rz) <= 6.5; });
    if (!b) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    if (b.register > 0) {
      p.money += b.register;
      this.toast(p, 'toast.deposited', { v: b.register }, 'good');
      this.sfx(p, 'cash');
      b.register = 0;
    }
    p.meDirty = true;
  }

  actBuyFrom(p, bizId) {
    const b = this.biz.get(bizId);
    if (!b || b.ownerId === p.id || this.phase !== 'day' || !this.type(b).buff) return;
    const owner = this.players.get(b.ownerId);
    if (!b.ownerOnline || (b.pausedUntil || 0) >= this.day) { this.toast(p, 'toast.notNow', {}, 'bad'); return; }
    const [qx, qz] = plotToWorld(this.plotOf(b), ...BIZ.queue[0]);
    if (dist(p.x, p.z, qx, qz) > 5) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    if (p.boughtFrom.includes(b.id)) { this.toast(p, 'toast.notNow', {}, 'bad'); return; }
    const price = playerPrice(b);
    if (!this.spend(p, price)) return;
    b.register += this.sale(b, price);
    if (owner) { owner.meDirty = true; this.toast(owner, 'toast.playerBought', { n: p.name, p: price }, 'good'); this.sfx(owner, 'cash'); }
    p.boughtFrom.push(b.id);
    this.applyBuff(p, this.type(b).buff);
    this.toast(p, 'toast.youBought', { n: owner?.name || '?' }, 'good');
    this.toast(p, 'toast.buffGot', { b: `#buff.${this.type(b).buff}` }, 'good');
    p.meDirty = true;
  }

  applyBuff(p, buffId) {
    const pb = this.bizOf(p);
    const def = PLAYER_BUFFS[buffId];
    switch (buffId) {
      case 'cleanrecord': {
        p.wanted = 0; p.crimeDays = 0; this.releasePolice(p.id);
        if (pb) {
          const idx = pb.reviews.findIndex((r) => r.k === 'r.scandal' || r.k === 'r.arrested');
          if (idx >= 0) pb.reviews.splice(idx, 1);
        }
        break;
      }
      case 'shine': if (pb) pb.boosts.shineDay = this.day; break;
      case 'contacts': if (pb) pb.boosts.contactsDay = this.day; break;
      case 'tuneup': {
        // the mechanic fixes your car too
        const car = this.carOf(p);
        if (car) car.hp = 100;
        p.carHp = 100;
        p.buffs.tuneup = this.day;
        break;
      }
      case 'antivirus': if (pb) pb.boosts.antivirusUntil = this.day + 1; break;
      default: p.buffs[buffId] = this.day + Math.max(1, def.days) - 1;
    }
    this.stateDirty = true; p.meDirty = true;
  }

  actUse(p, item) {
    if (!SHOP_ITEMS.find((x) => x.id === item)) return;
    const b = this.bizOf(p);
    switch (item) {
      case 'flyers': if (!b) return; b.boosts.flyersDay = this.day; break;
      case 'influencer': if (!b) return; this.addReview(b, 5, 'r.influencer'); this.addReview(b, 5, 'r.influencer'); break;
      case 'cash': p.money += 500; break;
      case 'premium': if (!b) return; b.boosts.premiumUntil = this.day + 2; break;
      case 'shoes': p.shoesDay = this.day; break;
      case 'lawyer': p.lawyerShield = true; break;
      case 'mask': p.maskDay = this.day; break;
      case 'alarmkit': if (!b) return; b.alarm = true; break;
      default: return;
    }
    this.sendTo(p, { t: 'used', item });
    this.toast(p, 'toast.itemUsed', { i: `#item.${item}` }, 'good');
    this.stateDirty = true; p.meDirty = true;
  }

  underSurveillance(p) {
    const b = this.bizOf(p);
    if (b && (b.pausedUntil || 0) >= this.day) { this.toast(p, 'prompt.paused', { d: b.pausedUntil }, 'bad'); return true; }
    return false;
  }

  actChannelStart(p, msg) {
    if (this.phase !== 'day' || p.jailT > 0 || p.channel) return;
    if (msg.kind === 'pick') {
      if (this.underSurveillance(p)) return;
      const n = this.npcs.get(msg.target);
      if (!n || n.robbed || n.state === 'counter' || dist(p.x, p.z, n.x, n.z) > 2.6) return;
      p.channel = { kind: 'pick', target: n.id, t: 0, total: CRIME.pickpocketTime };
    } else if (msg.kind === 'rob') {
      if (this.underSurveillance(p)) return;
      const b = this.biz.get(msg.target);
      if (!b) return;
      if (b.ownerId === p.id) { this.toast(p, 'toast.ownBiz', {}, 'bad'); return; }
      const plot = this.plotOf(b);
      const [rx, rz] = plotToWorld(plot, ...BIZ.register);
      if (!insideBusiness(plot, p.x, p.z) || dist(p.x, p.z, rx, rz) > 2.8) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
      if (b.robbedToday) { this.toast(p, 'prompt.robbedAlready', {}, 'bad'); return; }
      if (b.robbery) return;
      if (b.guard) { this.toast(p, 'toast.guardStopped', {}, 'bad'); this.setWanted(p, 1, 'pickpocket'); return; }
      let total = b.alarm ? CRIME.robTimeAlarm : CRIME.robTime;
      if ((p.buffs.lockpick || 0) >= this.day) total *= 0.6;
      b.robbery = { pid: p.id };
      // the alarm disabler from the Dark Web: no alarm, nobody calls the police (one of its 3 uses a day)
      const quiet = this.useDisabler(p);
      p.channel = { kind: 'rob', target: b.id, t: 0, total, quiet };
      const owner = this.players.get(b.ownerId);
      if (owner) { this.toast(owner, 'toast.robbingYou', {}, 'bad'); if (!quiet) this.sfx(owner, 'alarm'); }
      if (b.alarm && !quiet) {
        this.setWanted(p, 3, 'robbery');
        this.toast(p, 'toast.alarm', {}, 'bad');
        this.sfx(p, 'alarm');
      }
      this.stateDirty = true;
    } else if (msg.kind === 'fix') {
      const b = this.bizOf(p);
      const k = b?.type === 'mechanic' ? b.breakdown : null;
      if (!k || p.inCar || dist(p.x, p.z, k.x, k.z) > 4) return;
      p.channel = { kind: 'fix', target: k.id, t: 0, total: MECH.fixTime };
    } else if (msg.kind === 'fixOwn') {
      const car = this.carOf(p);
      if (!car || car.hp >= 100 || car.driver || this.bizOf(p)?.type !== 'mechanic' || dist(p.x, p.z, car.x, car.z) > 4) return;
      p.channel = { kind: 'fixOwn', target: car.id, t: 0, total: MECH.ownFix };
    } else if (msg.kind === 'deal') {
      const n = this.npcs.get(msg.target);
      if (!n || n.job !== 'buyer' || p.inCar || dist(p.x, p.z, n.x, n.z) > 2.8) return;
      if (!(p.deals || []).some((d) => d.id === n.id)) return;
      p.channel = { kind: 'deal', target: n.id, t: 0, total: DEAL.time };
    } else if (msg.kind === 'crack') {
      if (!this.crackStart(p, msg)) return;
    } else if (msg.kind === 'hack') {
      if (!p.contract || p.contract.big || p.contract.hacked || p.hasPackage) return;
      if (this.underSurveillance(p)) return;
      const hacker = this.bizOf(p)?.type === 'hacking';
      let total = CRIME.hackTimePhone * (hacker ? 0.7 : 1);
      if (msg.target === 'base') {
        const b = this.bizOf(p);
        if (!b) return;
        const [cx, cz] = plotToWorld(this.plotOf(b), ...BIZ.computer);
        if (dist(p.x, p.z, cx, cz) > 3) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
        total = CRIME.hackTimeBase * (hacker ? 1 : 1.5);
      }
      p.channel = { kind: 'hack', target: msg.target, t: 0, total, ax: p.x, az: p.z };
    } else return;
    p.meDirty = true;
  }

  cancelChannel(p) {
    const ch = p.channel;
    if (!ch) return;
    if (ch.kind === 'rob') {
      const b = this.biz.get(ch.target);
      if (b && b.robbery?.pid === p.id) { b.robbery = null; this.stateDirty = true; }
    }
    p.channel = null;
    p.meDirty = true;
  }

  actStopThief(p) {
    const b = this.bizOf(p);
    if (!b?.robbery) return;
    const thief = this.players.get(b.robbery.pid);
    if (!thief) { b.robbery = null; return; }
    if (dist(p.x, p.z, thief.x, thief.z) > 4.5) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    this.cancelChannel(thief);
    b.robbery = null;
    this.setWanted(thief, 2, 'robbery');
    this.toast(thief, 'toast.robStopped', {}, 'bad');
    this.toast(p, 'toast.stoppedThief', {}, 'good');
    this.stateDirty = true;
  }

  actDeliver(p) {
    if (!p.hasPackage || !p.contract) return;
    const d = this.city.drops.find((x) => x.id === p.contract.drop);
    if (!d || dist(p.x, p.z, d.x, d.z) > 5) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    let reward = p.contract.reward;
    if ((p.buffs.gamingpc || 0) >= this.day) reward = Math.round(reward * 1.25);
    p.money += reward;
    p.today.crime += reward;
    if (this.policeSees(p)) this.setWanted(p, 2, 'hack'); // seen handing over the package
    p.contract = null; p.hasPackage = false;
    this.toast(p, 'toast.delivered', { v: reward }, 'good');
    this.sfx(p, 'cash');
    this.refreshOffers(p);
    p.meDirty = true;
  }

  actNewBusiness(p) {
    if (!p.eliminated) return;
    p.eliminated = false; p.choseNew = true; p.money = START_MONEY; p.bizId = null; p.wanted = 0; p.loot = 0;
    p.buffs = {}; p.contract = null; p.hasPackage = false; p.today = newToday(); p.tokens = 0; p.debt = 0; p.elimReason = null;
    if (this.phase === 'day') {
      this.assignBusiness(p); p.scene = 'city'; this.placeAtBusiness(p); this.refreshOffers(p);
    } else {
      p.scene = 'lobby'; p.inVan = false; this.placeInLobby(p);
    }
    this.stateDirty = true; p.meDirty = true;
  }

  // ------------------------------------------------------------------ phases
  tick(dt = TICK) {
    this.time += dt;
    this.updateGrabs(dt);
    if (this.phase === 'lobby') this.tickLobby(dt);
    else if (this.phase === 'ride') { this.phaseT -= dt; if (this.phaseT <= 0) this.startDay(); }
    else if (this.phase === 'day') this.tickDay(dt);
    else if (this.phase === 'pickup') {
      this.phaseT -= dt;
      this.updateNpcs(dt);
      if (this.phaseT <= 0) this.toLobby();
    }
    this.broadcastSnap();
    this.flush(dt);
  }

  tickLobby(dt) {
    const act = this.active();
    for (const p of act) if (p.bot) p.inVan = true;
    const humans = act.filter((p) => !p.bot && p.scene !== 'jail');
    // when every human is behind bars the van leaves anyway: the days go on without them
    const allIn = (humans.length > 0 && humans.every((p) => p.inVan)) || (humans.length === 0 && this.allJailed());
    if (allIn || this.forced) {
      if (this.countdown == null) { this.countdown = VAN_COUNTDOWN; this.stateDirty = true; }
    } else if (this.countdown != null) { this.countdown = null; this.stateDirty = true; }
    if (this.countdown != null) {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      if (Math.ceil(this.countdown) !== before) this.stateDirty = true;
      if (this.countdown <= 0) this.startRide();
    }
  }

  startRide() {
    this.phase = 'ride'; this.phaseT = RIDE_SECONDS; this.countdown = null; this.forced = false;
    for (const p of this.players.values()) { p.bat = false; if (p.grabbing) this.releaseGrab(p); p.stunUntil = 0; }
    for (const p of this.active()) {
      if (p.scene === 'jail') continue;
      if (!p.bizId) {
        const b = this.assignBusiness(p);
        if (b) this.toast(p, 'toast.assigned', { b: `#biz.${b.type}` }, 'good');
      }
      p.scene = 'city';
    }
    for (const p of this.humans()) {
      const b = this.bizOf(p);
      if (!b) continue;
      for (const o of this.biz.values()) {
        if (o.id !== b.id && o.type === b.type) {
          const op = this.players.get(o.ownerId);
          this.toast(p, 'toast.rival', { n: op?.name || '?', b: `#biz.${b.type}` }, 'bad');
        }
      }
    }
    this.stateDirty = true;
  }

  assignBusiness(p) {
    const used = new Set([...this.biz.values()].map((b) => b.plot));
    const free = this.city.plots.filter((pl) => !used.has(pl.index));
    if (!free.length) return null;
    const plot = this.rng.pick(free);
    const type = this.rng.pick(p.bot ? BOT_BUSINESS_IDS : BUSINESS_IDS);
    const b = {
      id: this.newId('B'), type, ownerId: p.id, plot: plot.index, level: 1, decor: [],
      priceMult: p.bot ? this.rng.pick([0.9, 1, 1, 1.1, 1.2]) : 1, cashier: false, guard: false, alarm: false,
      register: 0, reviews: [], pausedUntil: 0, robbedToday: false, boosts: {}, heat: 0,
      ownerOnline: p.connected || p.bot, queue: [], robbery: null, receipts: true, xp: 0, luxury: false,
    };
    this.biz.set(b.id, b);
    p.bizId = b.id;
    this.stateDirty = true; p.meDirty = true;
    return b;
  }

  placeInLobby(p) {
    if (p.bot) {
      // bots are already sitting in the van
      const bots = [...this.players.values()].filter((x) => x.bot);
      const [x, y, z, ry] = vanSeat(bots.indexOf(p));
      this.teleport(p, x, y, z, ry, 'lobby');
      p.anim = 3;
      return;
    }
    const idx = [...this.players.values()].indexOf(p) % LOBBY.spawn.length;
    const [x, z] = LOBBY.spawn[idx];
    this.teleport(p, x, 0, z, Math.PI, 'lobby');
  }

  placeAtBusiness(p) {
    const b = this.bizOf(p);
    if (!b) {
      const pl = this.city.blocks.find((x) => x.kind === 'plaza');
      this.teleport(p, (pl.x0 + pl.x1) / 2 + 8, 0.12, (pl.z0 + pl.z1) / 2, 0, 'city');
      return;
    }
    const plot = this.plotOf(b);
    if (p.bot) {
      const [x, z] = plotToWorld(plot, ...BIZ.owner);
      this.teleport(p, x, 0.12, z, plot.rot, 'city');
    } else {
      const [x, z] = plotToWorld(plot, ...BIZ.doorOut);
      this.teleport(p, x, 0.12, z, plot.rot + Math.PI, 'city');
    }
  }

  teleport(p, x, y, z, ry, scene) {
    p.x = x; p.y = y; p.z = z; p.ry = ry; p.scene = scene;
    this.sendTo(p, { t: 'tp', x, y, z, ry, scene });
  }

  startDay() {
    this.phase = 'day'; this.clock = DAY_START_MIN;
    for (const b of this.biz.values()) {
      b.robbedToday = false; b.queue = []; b.robbery = null; b.custAcc = 0; b.custNext = this.rng.float(0.5, 1.2);
      const owner = this.players.get(b.ownerId);
      b.ownerOnline = !!owner && (owner.connected || owner.bot);
    }
    this.cars.clear();
    for (const p of this.players.values()) {
      p.today = newToday(); p.wanted = 0; p.loot = 0; p.hasPackage = false; p.contract = null; p.channel = null;
      p.cont = false; p.boughtFrom = []; p.crimeDays = 0; p.jailT = 0; p.inCar = null; p.stunUntil = 0; p.pick = null; p.house = null;
      if (!(p.connected || p.bot) || p.eliminated) continue;
      p.inVan = false;
      p.today.startClock = DAY_START_MIN;
      const b = this.bizOf(p);
      if (b && (b.pausedUntil || 0) >= this.day) p.today.paused = true;
      if (p.jailUntil >= this.day) {
        // still serving the sentence: the day goes by behind bars
        p.today.paused = true;
        this.placeInCell(p);
        p.meDirty = true;
        continue;
      }
      if (p.scene === 'jail') { p.jailUntil = 0; this.toast(p, 'toast.released', {}, 'good'); }
      this.placeAtBusiness(p);
      this.spawnCarFor(p);
      p.offers = [];
      this.refreshOffers(p);
      p.meDirty = true;
    }
    this.npcs.clear();
    this.broadcast({ t: 'npcClear' });
    const target = this.pedTarget();
    for (let i = 0; i < target; i++) this.addPed(this.rng.int(0, this.city.nodes.length - 1));
    this.spawnPolice();
    this.resetJobs();
    this.rateT = 0;
    this.stateDirty = true;
  }

  /** Every human player is in a cell: time runs fast until somebody is out. */
  allJailed() {
    const hs = this.humans();
    return hs.length > 0 && hs.every((p) => p.scene === 'jail');
  }

  tickDay(dt) {
    this.clock += (dt * MIN_SPAN * (this.allJailed() ? 12 : 1)) / this.dayLength;
    this.rateT -= dt;
    if (this.rateT <= 0) {
      this.rateT = 2;
      this.rates = E.customerRates([...this.biz.values()], this.day);
    }
    this.spawnCustomers(dt);
    this.maintainPeds(dt);
    this.updateNpcs(dt);
    this.updateQueues(dt);
    this.updateChannels(dt);
    this.updatePolice(dt);
    this.updateWanted(dt);
    this.updateJail(dt);
    this.tickHeist(dt);
    this.updateOffers(dt);
    this.tickJobs(dt);
    if (this.clock >= DAY_END_MIN) this.endDay();
  }

  endDay() {
    this.phase = 'pickup';
    this.phaseT = PICKUP_SECONDS;
    this.clock = DAY_END_MIN;
    const day = this.day;
    const quota = E.quotaFor(day);
    // 20:00: shops close, customers go home, the police stop chasing; the van comes to pick everyone up
    for (const b of this.biz.values()) { this.kickQueue(b); b.robbery = null; }
    this.police = [];
    for (const p of this.players.values()) {
      p.pick = null;
      if (p.scene === 'house') this.leaveHouse(p);
      if (p.inCar) { const c = this.cars.get(p.inCar); if (c) { c.driver = null; c.v = 0; p.carHp = c.hp; } p.inCar = null; }
      if (p.grabbing) this.releaseGrab(p);
    }
    for (const c of this.cars.values()) { const o = this.players.get(c.ownerId); if (o) o.carHp = c.hp; }
    const results = [];
    for (const p of this.players.values()) {
      p.channel = null; p.wanted = 0; p.loot = 0; p.jailT = 0; p.hasPackage = false; p.contract = null;
      if (p.eliminated) continue;
      const b = this.bizOf(p);
      const online = p.connected || p.bot;
      if (!b || !online) continue;
      // the register goes to the bank (the branch's too)
      p.money += b.register; b.register = 0;
      const br = b.branchId && this.biz.get(b.branchId);
      if (br) { p.money += br.register; br.register = 0; }
      const earned = E.dayEarnings(p.today);
      const late = (p.today.startClock ?? DAY_START_MIN) > QUOTA.lateStartMin;
      const exempt = p.today.paused || (b.pausedUntil || 0) >= day || late;
      const quotaMet = exempt || earned >= quota;
      for (const site of [b, br].filter(Boolean)) {
        if (!site.guard) continue;
        if (p.money >= E.guardCost(site)) { p.money -= E.guardCost(site); p.today.guard = (p.today.guard || 0) + E.guardCost(site); }
        else { site.guard = false; this.toast(p, 'toast.guardQuit', {}, 'bad'); }
      }
      let bankrupt = false, debtPaid = 0;
      // unpaid fines first, then the bills (every 5 days)
      if (p.debt > 0) {
        if (p.money >= p.debt) { p.money -= p.debt; debtPaid = p.debt; p.debt = 0; } else bankrupt = true;
      }
      const bills = E.billsDue(b, day, br);
      if (bills && !bankrupt) {
        if (p.money >= bills.total) { p.money -= bills.total; p.today.bills = bills.total; } else bankrupt = true;
      }
      if (b.type === 'scam' && !bankrupt) {
        b.heat = clamp((b.heat || 0) + CRIME.scamRaidHeatPerDay, 0, 0.6);
        if (this.rng.chance(b.heat)) {
          const days = this.rng.int(1, 3);
          b.pausedUntil = Math.max(b.pausedUntil || 0, day + days);
          b.heat = 0;
          this.addReview(b, 1, 'r.arrested');
          this.toast(p, 'toast.raid', { d: day + days }, 'bad');
        }
      }
      const reason = bankrupt ? 'bankrupt' : quotaMet ? null : 'quota';
      results.push({ p, b, bills, earned, quotaMet, exempt, reason, debtPaid });
    }
    const { dayBoard, allBoard } = this.leaderboards(day, results);
    for (const r of results) {
      const { p, b, bills } = r;
      if (r.reason) { p.pendingElim = r.reason; p.elimReason = r.reason; }
      this.sendTo(p, {
        t: 'summary', day, quota, reason: r.reason, earned: r.earned, quotaMet: r.quotaMet, exempt: r.exempt,
        today: p.today, balance: p.money, rating: E.ratingOf(b.reviews), nReviews: b.reviews.length,
        billsNeeded: bills?.total || 0, debtPaid: r.debtPaid, debt: p.debt || 0,
        nextBills: { days: E.daysUntilBills(day) || BILL_PERIOD_DAYS, total: E.upcomingBills(b, this.biz.get(b.branchId)).total },
        type: b.type, plot: b.plot, dayBoard, allBoard,
      });
      p.meDirty = true;
    }
    for (const p of this.humans()) {
      if (!results.find((r) => r.p === p)) this.sendTo(p, { t: 'summary', day, quota, spectator: true, today: p.today, balance: p.money, dayBoard, allBoard });
    }
    for (const b of this.biz.values()) if (b.breakdown) this.endBreakdown(b);
    this.resetJobs();
    this.stateDirty = true;
  }

  /** Best of the day (today's earnings, today's stars, today's tokens) and overall (money, rating, tokens). */
  leaderboards(day, results) {
    const list = [...this.players.values()].filter((p) => (p.connected || p.bot) && this.bizOf(p));
    const elim = new Map(results.filter((r) => r.reason).map((r) => [r.p.id, r.reason]));
    const dayBoard = list.map((p) => {
      const b = this.bizOf(p);
      const todays = b.reviews.filter((r) => r.d === day);
      const stars = todays.length ? Math.round((todays.reduce((s, r) => s + r.s, 0) / todays.length) * 10) / 10 : null;
      const earned = E.dayEarnings(p.today);
      const tokens = p.today.tokens || 0;
      return { id: p.id, name: p.name, bot: p.bot, type: b.type, earned, stars, nStars: todays.length, tokens,
        score: E.scoreOf({ money: earned, stars, nStars: todays.length, tokens }), out: elim.get(p.id) || null };
    }).sort((a, c) => c.score - a.score);
    const allBoard = list.map((p) => {
      const b = this.bizOf(p);
      const rating = E.ratingOf(b.reviews);
      return { id: p.id, name: p.name, bot: p.bot, type: b.type, money: p.money, rating, nReviews: b.reviews.length, tokens: p.tokens || 0,
        score: E.scoreOf({ money: p.money, stars: rating, nStars: b.reviews.length, tokens: p.tokens || 0 }), out: elim.get(p.id) || null };
    }).sort((a, c) => c.score - a.score);
    return { dayBoard, allBoard };
  }

  toLobby() {
    this.day += 1;
    this.phase = 'lobby';
    this.countdown = null; this.forced = false;
    this.npcs.clear();
    this.police = [];
    this.broadcast({ t: 'npcClear' });
    for (const p of this.players.values()) {
      if (p.pendingElim) {
        // the businesses of those who went bankrupt or missed the quota are gone
        const b = this.bizOf(p);
        if (b) this.removeBusiness(b);
        p.bizId = null; p.pendingElim = null; p.debt = 0;
        if (p.bot) { p.money = START_MONEY; p.tokens = 0; } else { p.eliminated = true; p.choseNew = false; }
      }
      p.cont = false; p.wanted = 0; p.channel = null; p.jailT = 0;
      p.inVan = !!p.bot;
      if (p.scene === 'jail' && p.jailUntil >= this.day && !p.eliminated) { p.meDirty = true; continue; }
      if (p.scene === 'jail' && !p.eliminated) { p.jailUntil = 0; this.toast(p, 'toast.released', {}, 'good'); }
      if (p.connected || p.bot) this.placeInLobby(p);
      p.meDirty = true;
    }
    this.cars.clear();
    this.stateDirty = true;
    this.save();
  }

  save() {
    if (this.onSave) this.onSave(this.serialize());
  }

  serialize() {
    const day = this.phase === 'pickup' ? this.day + 1 : this.day;
    const humans = [...this.players.values()].filter((p) => !p.bot);
    return {
      v: 1,
      meta: { name: this.saveName, day, players: humans.length, updatedAt: Date.now() },
      seed: this.seed, day, nextId: this.nextId,
      players: [...this.players.values()].map((p) => ({
        id: p.id, profileId: p.profileId, name: p.name, app: p.app, bot: p.bot, money: p.pendingElim && p.bot ? START_MONEY : p.money,
        bizId: p.pendingElim ? null : p.bizId, eliminated: p.eliminated || (!!p.pendingElim && !p.bot), buffs: p.buffs,
        lawyerShield: p.lawyerShield, botKind: p.botKind, botDelay: p.botDelay, tokens: p.tokens || 0, debt: p.pendingElim ? 0 : p.debt || 0,
        car: p.car, carHp: p.carHp ?? 100, jailUntil: p.jailUntil || 0, dark: p.dark || null,
      })),
      biz: [...this.biz.values()].filter((b) => !this.players.get(b.ownerId)?.pendingElim).map((b) => ({
        id: b.id, type: b.type, ownerId: b.ownerId, plot: b.plot, level: b.level, decor: b.decor, priceMult: b.priceMult,
        cashier: b.cashier, guard: b.guard, alarm: b.alarm, reviews: b.branchOf ? [] : b.reviews.slice(-60), pausedUntil: b.pausedUntil,
        boosts: b.boosts, heat: b.heat, floors: b.floors || 1, courier: !!b.courier, branchOf: b.branchOf || null, branchId: b.branchId || null,
        xp: b.xp || 0, luxury: !!b.luxury, receipts: b.receipts !== false,
      })),
    };
  }

  load(save) {
    this.nextId = save.nextId || 1;
    this.day = save.day || 1;
    for (const sp of save.players || []) {
      const p = this.makePlayer({ profileId: sp.profileId, bot: sp.bot, name: sp.name, app: sp.app });
      this.players.delete(p.id);
      Object.assign(p, sp, { connected: false, conn: null, inVan: !!sp.bot, today: newToday(), offers: [] });
      this.players.set(p.id, p);
      if (p.bot) this.placeInLobby(p);
    }
    for (const sb of save.biz || []) {
      const owner = this.players.get(sb.ownerId);
      if (!BUSINESS_TYPES[sb.type]) continue;
      this.biz.set(sb.id, {
        decor: [], reviews: [], boosts: {}, heat: 0, priceMult: 1, floors: 1, courier: false, xp: 0, luxury: false, receipts: true, ...sb,
        register: 0, queue: [], robbery: null, robbedToday: false, ownerOnline: !!owner?.bot,
      });
    }
    // a branch shares the reviews of its main shop; drop links that point nowhere
    for (const b of this.biz.values()) {
      if (b.branchOf) {
        const main = this.biz.get(b.branchOf);
        if (!main) { this.biz.delete(b.id); continue; }
        b.reviews = main.reviews; b.boosts = main.boosts;
      }
      if (b.branchId && !this.biz.get(b.branchId)) b.branchId = null;
    }
    this.resetJobs();
  }

  // ------------------------------------------------------------------ NPCs
  pedTarget() { return 34 + 3 * Math.max(1, this.humans().length); }

  randomItems() {
    const n = this.rng.int(0, 2);
    const out = [];
    for (let i = 0; i < n; i++) {
      const it = this.rng.weighted(LOOT_TABLE);
      out.push({ id: it.id, v: this.rng.int(it.min, it.max) });
    }
    return out;
  }

  addNpc(kind, node, at = null) {
    const [x, z] = at || this.city.nodes[node];
    const n = {
      id: this.newId('N'), kind, seed: this.rng.int(1, 1e9), x, z, ry: 0, path: null, pi: 0,
      speed: this.rng.float(1.2, 1.6), state: 'walk', items: this.randomItems(), robbed: false, anim: 0,
      bizId: null, qIndex: -1, waitT: 0, patience: 25, q: 0, name: this.rng.pick(NPC_NAMES), node,
    };
    this.npcs.set(n.id, n);
    this.broadcast(this.npcAddMsg(n));
    return n;
  }
  npcAddMsg(n) { return { t: 'npcAdd', id: n.id, kind: n.kind, seed: n.seed, x: round2(n.x), z: round2(n.z) }; }
  removeNpc(n) { this.npcs.delete(n.id); this.broadcast({ t: 'npcDel', id: n.id }); }

  addPed(node) {
    const n = this.addNpc('ped', node);
    n.path = this.wanderPath(node);
    return n;
  }

  wanderPath(node, steps = this.rng.int(6, 16)) {
    const pts = [this.city.nodes[node]];
    let cur = node, prev = -1;
    for (let i = 0; i < steps; i++) {
      const opts = this.city.adj[cur].filter((x) => x !== prev);
      const nx = opts.length ? this.rng.pick(opts) : prev;
      if (nx < 0) break;
      prev = cur; cur = nx;
      pts.push(this.city.nodes[cur]);
    }
    return pts;
  }

  pickNodeAround(node, minD, maxD) {
    const [ox, oz] = this.city.nodes[node];
    for (let tries = 0; tries < 25; tries++) {
      let cur = node;
      const steps = this.rng.int(3, 12);
      for (let i = 0; i < steps; i++) cur = this.rng.pick(this.city.adj[cur]);
      const d = dist(ox, oz, ...this.city.nodes[cur]);
      if (d >= minD && d <= maxD) return cur;
    }
    return this.rng.pick(this.city.adj[node]);
  }

  maintainPeds(dt) {
    this.pedT -= dt;
    if (this.pedT > 0) return;
    this.pedT = 1.5;
    let peds = 0;
    for (const n of this.npcs.values()) if (n.state === 'walk' || n.state === 'flee') peds++;
    if (peds >= this.pedTarget()) return;
    const humans = this.humans().filter((p) => p.scene === 'city');
    for (let tries = 0; tries < 10; tries++) {
      const node = this.rng.int(0, this.city.nodes.length - 1);
      const [x, z] = this.city.nodes[node];
      if (humans.every((p) => dist(p.x, p.z, x, z) > 45)) { this.addPed(node); return; }
    }
  }

  spawnCustomers(dt) {
    for (const [bid, rate] of Object.entries(this.rates)) {
      const b = this.biz.get(bid);
      if (!b || !E.isOpen(b, this.day)) continue;
      // arrivals are spread over the day with a little randomness: a good shop gets a steady flow
      b.custAcc = (b.custAcc || 0) + (rate * dt) / this.dayLength;
      if (b.custNext == null) b.custNext = this.rng.float(0.5, 1.2);
      if (b.custAcc >= b.custNext) {
        b.custAcc -= b.custNext;
        b.custNext = this.rng.float(0.6, 1.4);
        this.spawnCustomer(b);
      }
    }
  }

  spawnCustomer(b) {
    if (b.queue.length >= E.queueCapacity(b)) return;
    const plot = this.plotOf(b);
    const boss = this.rng.chance(E.businessmanChance(E.ratingOf(b.reviews)));
    let n = null;
    if (!boss) {
      const [px, pz] = this.city.nodes[plot.node];
      for (const c of this.npcs.values()) {
        if (c.state === 'walk' && c.kind === 'ped' && !c.robbed && dist2(c.x, c.z, px, pz) < 60 * 60) { n = c; break; }
      }
    }
    if (!n) n = this.addNpc(boss ? 'boss' : 'cust', this.pickNodeAround(plot.node, 25, 60));
    const from = nearestNode(this.city, n.x, n.z);
    const path = findPath(this.city, from, plot.node) || [this.city.nodes[plot.node]];
    b.queue.push(n.id);
    n.qIndex = b.queue.length - 1;
    n.bizId = b.id; n.state = 'toShop'; n.waitT = 0; n.patience = E.patienceSeconds(b); n.speed = 1.8;
    n.q = this.rng.int(0, poolSize('q.generic') - 1); n.notified = false;
    n.path = [[n.x, n.z], ...path, plotToWorld(plot, ...BIZ.lotFront), plotToWorld(plot, ...BIZ.doorOut),
      plotToWorld(plot, ...BIZ.doorIn), plotToWorld(plot, ...BIZ.queue[n.qIndex])];
    n.pi = 0;
  }

  updateNpcs(dt) {
    for (const n of this.npcs.values()) {
      let moving = false;
      if (n.path && n.pi < n.path.length - 1) {
        const [tx, tz] = n.path[n.pi + 1];
        const dx = tx - n.x, dz = tz - n.z;
        const d = Math.hypot(dx, dz);
        const step = n.speed * dt;
        if (d <= step) { n.x = tx; n.z = tz; n.pi++; }
        else { n.x += (dx / d) * step; n.z += (dz / d) * step; }
        if (d > 0.01) n.ry = Math.atan2(dx, dz);
        moving = true;
      }
      if (!moving) this.npcArrived(n);
      n.anim = moving ? (n.speed > 3 ? 2 : 1) : 0;
    }
  }

  npcArrived(n) {
    if (n.state === 'walk' || n.state === 'flee') {
      n.state = 'walk'; n.speed = this.rng.float(1.2, 1.6);
      const node = nearestNode(this.city, n.x, n.z);
      n.path = this.wanderPath(node); n.pi = 0;
      n.path[0] = [n.x, n.z];
    } else if (n.state === 'toShop') {
      const b = this.biz.get(n.bizId);
      if (!b) { this.npcToStreet(n); return; }
      n.state = b.queue[0] === n.id ? 'counter' : 'queue';
      n.ry = this.plotOf(b).rot + Math.PI;
      n.path = null;
    } else if (n.state === 'toStand') {
      n.state = 'wait'; n.path = null;
    } else if (n.state === 'leave') {
      if (n.kind === 'boss' || this.npcs.size > this.pedTarget() + 12) this.removeNpc(n);
      else { n.state = 'walk'; this.npcArrived(n); }
    }
  }

  npcToStreet(n) {
    n.state = 'leave'; n.bizId = null; n.speed = 1.6;
    const node = nearestNode(this.city, n.x, n.z);
    n.path = [[n.x, n.z], ...this.wanderPath(node, this.rng.int(4, 8))]; n.pi = 0;
  }

  updateQueues(dt) {
    for (const b of this.biz.values()) {
      if (!b.queue.length) continue;
      if (!E.isOpen(b, this.day)) { this.kickQueue(b); continue; }
      const front = this.npcs.get(b.queue[0]);
      if (!front) { b.queue.shift(); this.reflowQueue(b); continue; }
      if (front.state !== 'counter') continue;
      front.waitT += dt;
      const owner = this.players.get(b.ownerId);
      if (!front.notified) {
        front.notified = true;
        if (owner && !owner.bot) {
          const [rx, rz] = plotToWorld(this.plotOf(b), ...BIZ.register);
          if (dist(owner.x, owner.z, rx, rz) > 8) this.toast(owner, 'toast.newCustomer', {}, 'info');
          this.sfx(owner, 'bell');
        }
        if (owner) owner.meDirty = true;
      }
      if (owner?.bot && front.waitT > owner.botDelay) {
        const r = this.rng.next();
        this.serve(b, front, r < owner.botKind ? 'kind' : r < owner.botKind + 0.35 ? 'neutral' : 'rude');
      } else if (b.cashier && front.waitT > 4.5) {
        this.serve(b, front, 'cashier');
      } else if (front.waitT > front.patience) {
        this.addReview(b, this.rng.chance(0.7) ? 1 : 2, 'r.unserved', front);
        if (owner) this.toast(owner, 'toast.lostCustomer', {}, 'bad');
        this.customerLeave(b, front);
      }
    }
  }

  serve(b, n, tone) {
    if (this.type(b).kind === 'taxi') { this.taxiBooking(b, n, tone); return; }
    const owner = this.players.get(b.ownerId);
    let kindness = E.KINDNESS[tone] ?? 3;
    if (tone !== 'cashier') {
      kindness += E.decorSum(b, 'kindness');
      if (owner && (owner.buffs.charm || 0) >= this.day) kindness += 0.6;
    }
    kindness = clamp(kindness, 1, 5);
    const price = E.unitPrice(b) * (n.kind === 'boss' ? 2 : 1);
    const net = this.sale(b, price, n.kind === 'boss' ? XP.boss : XP.sale);
    b.register += net;
    if (owner) { owner.today.served++; owner.meDirty = true; }
    const stars = E.reviewStars({
      kindness, priceMult: b.priceMult, quality: E.qualityScore(b, this.day), venue: E.venueScore(b), waited: n.waitT, luxury: !!b.luxury,
    }, () => this.rng.next());
    this.addReview(b, stars, `r.${stars}`, n);
    if (owner && n.kind === 'boss') { owner.tokens += TOKENS_PER_BUSINESSMAN; owner.today.tokens += TOKENS_PER_BUSINESSMAN; }
    if (owner && !owner.bot) {
      this.toast(owner, 'toast.sale', { p: net }, 'good');
      this.sfx(owner, 'cash');
      if (n.kind === 'boss') {
        this.sendTo(owner, { t: 'tokens', n: TOKENS_PER_BUSINESSMAN });
        this.toast(owner, 'toast.businessman', { n: TOKENS_PER_BUSINESSMAN }, 'gold');
        this.sfx(owner, 'gold');
      }
    }
    if (owner) { owner.anim = owner.bot ? 4 : owner.anim; }
    this.customerLeave(b, n);
  }

  addReview(b, s, key, npc = null) {
    b.reviews.push({ s, k: key, i: this.rng.int(0, Math.max(0, poolSize(key) - 1)), n: npc?.name || this.rng.pick(NPC_NAMES), d: this.day });
    if (b.reviews.length > 80) b.reviews.splice(0, b.reviews.length - 80);
    const owner = this.players.get(b.ownerId);
    if (owner) owner.meDirty = true;
  }

  customerLeave(b, n) {
    b.queue = b.queue.filter((id) => id !== n.id);
    const plot = this.plotOf(b);
    n.state = 'leave'; n.bizId = null; n.speed = 1.7;
    const back = [[n.x, n.z], plotToWorld(plot, ...BIZ.doorIn), plotToWorld(plot, ...BIZ.doorOut), plotToWorld(plot, ...BIZ.lotFront)];
    n.path = [...back, ...this.wanderPath(plot.node, this.rng.int(3, 7))]; n.pi = 0;
    this.reflowQueue(b);
    const owner = this.players.get(b.ownerId);
    if (owner) owner.meDirty = true;
  }

  reflowQueue(b) {
    const plot = this.plotOf(b);
    b.queue.forEach((id, i) => {
      const n = this.npcs.get(id);
      if (!n) return;
      n.qIndex = i;
      const spot = plotToWorld(plot, ...BIZ.queue[i]);
      if (n.state === 'queue' || n.state === 'counter') {
        n.state = 'toShop'; n.path = [[n.x, n.z], spot]; n.pi = 0;
      } else if (n.state === 'toShop' && n.path) {
        n.path[n.path.length - 1] = spot;
      }
    });
  }

  kickQueue(b) {
    for (const id of [...b.queue]) {
      const n = this.npcs.get(id);
      if (n) { b.queue = b.queue.filter((x) => x !== id); this.npcToStreet(n); }
    }
    b.queue = [];
  }

  // ------------------------------------------------------------------ crime & police
  updateChannels(dt) {
    for (const p of this.players.values()) {
      const ch = p.channel;
      if (!ch) continue;
      ch.t += dt;
      if (ch.kind === 'pick') {
        const n = this.npcs.get(ch.target);
        if (!n || dist(p.x, p.z, n.x, n.z) > 3.2) { this.cancelChannel(p); continue; }
        if (ch.t >= ch.total) this.completePickpocket(p, n);
      } else if (ch.kind === 'rob') {
        const b = this.biz.get(ch.target);
        if (!b) { this.cancelChannel(p); continue; }
        const [rx, rz] = plotToWorld(this.plotOf(b), ...BIZ.register);
        if (dist(p.x, p.z, rx, rz) > 3.4) { this.cancelChannel(p); continue; }
        if (ch.t >= ch.total) this.completeRobbery(p, b, ch.quiet);
      } else if (ch.kind === 'fix') {
        const k = this.bizOf(p)?.breakdown;
        if (!k || k.id !== ch.target || dist(p.x, p.z, k.x, k.z) > 4.6) { this.cancelChannel(p); continue; }
        if (ch.t >= ch.total) this.completeFix(p);
      } else if (ch.kind === 'fixOwn') {
        const car = this.carOf(p);
        if (!car || car.driver || dist(p.x, p.z, car.x, car.z) > 4.6) { this.cancelChannel(p); continue; }
        if (ch.t >= ch.total) this.completeFixOwn(p);
      } else if (ch.kind === 'deal') {
        const n = this.npcs.get(ch.target);
        if (!n || dist(p.x, p.z, n.x, n.z) > 3.4) { this.cancelChannel(p); continue; }
        if (ch.t >= ch.total) this.completeDeal(p, n);
      } else if (ch.kind === 'crack') {
        // inside the house nobody sees you: no police while the vault is being cracked
        if (!this.crackStillOk(p)) { this.cancelChannel(p); continue; }
        if (ch.t >= ch.total) this.vaultOpened(p, ch.target === 'pc');
      } else if (ch.kind === 'hack') {
        if (dist(p.x, p.z, ch.ax, ch.az) > 2.5) { this.cancelChannel(p); continue; }
        ch.seenT = (ch.seenT || 0) - dt;
        if (ch.seenT <= 0) { ch.seenT = 0.4; if (p.wanted < 2 && this.policeSees(p)) this.setWanted(p, 2, 'hack'); }
        if (ch.t >= ch.total) {
          p.channel = null; p.hasPackage = true;
          if (p.contract) p.contract.hacked = true;
          this.toast(p, 'toast.hacked', {}, 'good');
          this.sfx(p, 'upgrade');
          p.meDirty = true;
        }
      }
    }
  }

  policeNear(x, z, r) { return this.police.some((o) => dist(o.x, o.z, x, z) < r); }

  /** Can an officer see the player right now (close enough, nothing in between)? */
  policeSees(p, r = 26) {
    return this.police.some((o) => dist2(o.x, o.z, p.x, p.z) < r * r && !segmentBlocked(this.city, o.x, o.z, p.x, p.z));
  }

  completePickpocket(p, n) {
    p.channel = null;
    n.robbed = true;
    const item = n.items.shift();
    const thief = this.bizOf(p)?.type === 'thief';
    let v = 0;
    if (!item || item.v <= 0) this.toast(p, 'toast.pickEmpty', {}, 'info');
    else {
      v = Math.round(item.v * (thief ? CRIME.thiefLootMult : 1) * this.jobMult(p));
      p.money += v;
      p.today.crime += v;
      this.toast(p, 'toast.pickpocket', { i: `@loot.${item.id}`, v }, 'good');
      this.sfx(p, 'steal');
    }
    if (this.noticed(p, thief ? CRIME.noticeChanceThief : CRIME.noticeChance)) {
      this.setWanted(p, 1, 'pickpocket');
      n.state = 'flee'; n.speed = 4.2;
      const node = nearestNode(this.city, n.x, n.z);
      n.path = [[n.x, n.z], ...this.wanderPath(node, 4)]; n.pi = 0;
    }
    if (p.wanted > 0) p.loot += v; // stolen while the police are after you: confiscated if they catch you
    p.meDirty = true;
  }

  /** Did someone see the crime? The victim, people nearby and above all the police. */
  noticed(p, base) {
    if (this.policeSees(p)) return true;
    let chance = base;
    for (const n of this.npcs.values()) {
      if (n.state !== 'walk' || n.robbed) continue;
      if (dist2(n.x, n.z, p.x, p.z) < CRIME.witnessRange * CRIME.witnessRange) chance += CRIME.witnessBonus;
    }
    if (p.maskDay === this.day) chance *= CRIME.maskNoticeMult;
    return this.rng.chance(Math.min(0.92, chance));
  }

  completeRobbery(p, b, quiet = false) {
    p.channel = null;
    b.robbery = null;
    const amount = E.robberyAmount(b.register);
    b.register -= amount;
    b.robbedToday = true;
    p.money += amount;
    p.today.crime += amount;
    const owner = this.players.get(b.ownerId);
    if (owner) {
      owner.today.stolen += amount; owner.meDirty = true;
      this.toast(owner, 'toast.robbedYou', { v: amount }, 'bad');
      this.sfx(owner, 'alarm');
    }
    if (amount > 0) { this.toast(p, 'toast.robSuccess', { v: amount }, 'good'); this.sfx(p, 'steal'); }
    else this.toast(p, 'toast.robEmpty', {}, 'info');
    // with the alarm switched off only an officer who sees you can still call it in
    if (!quiet || this.policeSees(p)) this.setWanted(p, Math.max(2, p.wanted), 'robbery');
    if (p.wanted > 0) p.loot += amount;
    this.stateDirty = true; p.meDirty = true;
  }

  /** quiet: the caller has already told the player (the house alarm has its own toast and siren). */
  setWanted(p, level, crime, quiet = false) {
    const was = p.wanted;
    p.wanted = Math.max(p.wanted, level);
    p.escapeT = 0;
    const days = crime === 'hack' ? (p.contract?.days || 1) : (ARREST_DAYS[crime] || 1);
    p.crimeDays = Math.max(p.crimeDays || 0, days);
    if (was === 0 && quiet) { p.spotted = false; p.wantedT = 0; }
    else if (was === 0) {
      p.spotted = false; p.wantedT = 0;
      this.toast(p, 'toast.wanted', {}, 'bad');
      this.sfx(p, 'siren');
    }
    this.dispatchPolice(p);
    this.stateDirty = true; p.meDirty = true;
  }

  /** Officers start the chase straight away; if nobody is close, a patrol car drops two officers nearby. */
  dispatchPolice(p) {
    if (p.scene !== 'city') return; // inside a house: see stakeout()
    const want = Math.min(6, 1 + p.wanted);
    let chasers = this.police.filter((o) => o.target === p.id).length;
    const free = this.police.filter((o) => !o.target).sort((a, c) => dist2(a.x, a.z, p.x, p.z) - dist2(c.x, c.z, p.x, p.z));
    for (const o of free) {
      if (chasers >= want) break;
      if (dist(o.x, o.z, p.x, p.z) > 70) break;
      o.target = p.id; o.state = 'chase'; o.repathT = 0; o.lastX = p.x; o.lastZ = p.z; chasers++;
    }
    let spawned = 0;
    while (chasers < want && this.police.length < POLICE.maxOfficers && spawned < 3) {
      const o = this.spawnResponder(p);
      if (!o) break;
      o.target = p.id; o.state = 'chase'; o.repathT = 0; o.lastX = p.x; o.lastZ = p.z;
      chasers++; spawned++;
    }
    if (spawned) this.toast(p, 'toast.policeComing', {}, 'bad');
  }

  /** A new officer on a street corner 26-42 m from the suspect (just out of the way, not in front of them). */
  spawnResponder(p) {
    let best = null;
    for (let i = 0; i < this.city.nodes.length; i++) {
      const [x, z] = this.city.nodes[i];
      const d = dist(x, z, p.x, p.z);
      if (d < POLICE.respondMin || d > POLICE.respondMax) continue;
      const score = (segmentBlocked(this.city, x, z, p.x, p.z) ? 0 : 10) + this.rng.next();
      if (!best || score < best.score) best = { i, score };
    }
    if (!best) return null;
    const [x, z] = this.city.nodes[best.i];
    const o = this.makeOfficer(x, z, best.i);
    o.temp = true;
    this.police.push(o);
    return o;
  }

  makeOfficer(x, z, node) {
    return {
      id: 'O' + (this.nextId++).toString(36), x, z, ry: 0, path: this.wanderPath(node), pi: 0, state: 'patrol', target: null,
      repathT: 0, arrestT: 0, anim: 0, sees: false, losT: 0, temp: false,
    };
  }

  releasePolice(pid) {
    for (const o of this.police) if (o.target === pid) { o.target = null; o.state = 'patrol'; o.path = null; o.arrestT = 0; o.inCar = false; }
  }

  spawnPolice() {
    this.police = [];
    const count = POLICE.baseOfficers + Math.floor(this.humans().length / 2) * POLICE.perTwoPlayers;
    // one at the station, one patrolling near each player's shop, the rest anywhere
    const nodes = [this.city.station.node];
    for (const p of this.humans()) {
      const b = this.bizOf(p);
      if (b && nodes.length < count) nodes.push(this.pickNodeAround(this.plotOf(b).node, 25, 60));
    }
    while (nodes.length < count) nodes.push(this.rng.int(0, this.city.nodes.length - 1));
    for (const node of nodes) {
      const [x, z] = this.city.nodes[node];
      this.police.push(this.makeOfficer(x, z, node));
    }
    this.beatT = this.rng.float(...POLICE.beatEvery);
  }

  moveAlong(o, speed, dt) {
    if (!o.path || o.pi >= o.path.length - 1) return false;
    const [tx, tz] = o.path[o.pi + 1];
    const dx = tx - o.x, dz = tz - o.z;
    const d = Math.hypot(dx, dz);
    const step = speed * dt;
    if (d <= step) { o.x = tx; o.z = tz; o.pi++; } else { o.x += (dx / d) * step; o.z += (dz / d) * step; }
    if (d > 0.01) o.ry = Math.atan2(dx, dz);
    return true;
  }

  updatePolice(dt) {
    const wanted = [...this.players.values()].filter((p) => p.wanted > 0 && p.scene === 'city' && p.jailT <= 0 && (p.connected || p.bot));
    for (const o of this.police) {
      if (o.target) {
        const t = this.players.get(o.target);
        if (!t || !t.wanted || t.scene !== 'city' || t.jailT > 0) { o.target = null; o.state = 'patrol'; o.path = null; o.arrestT = 0; }
        else if (o.sees) t.spotted = true;
      }
      if (!o.target && !(o.state === 'stakeout' && this.time < (o.reactAt || 0))) {
        for (const p of wanted) {
          const chasers = this.police.filter((x) => x.target === p.id).length;
          if (chasers >= p.wanted * 2 + 1) continue;
          if (dist(o.x, o.z, p.x, p.z) < POLICE.sightRange && !segmentBlocked(this.city, o.x, o.z, p.x, p.z)) {
            o.target = p.id; o.state = 'chase'; o.repathT = 0; o.lastX = p.x; o.lastZ = p.z; break;
          }
        }
      }
      let moving = false;
      if (o.state === 'chase') {
        const t = this.players.get(o.target);
        const d = dist(o.x, o.z, t.x, t.z);
        o.losT -= dt;
        if (o.losT <= 0) { o.losT = 0.4; o.sees = d < POLICE.sightRange * 1.3 && !segmentBlocked(this.city, o.x, o.z, t.x, t.z); }
        // from 2 stars, officers far away (or chasing a car) drive a patrol car
        const tCar = t.inCar ? this.cars.get(t.inCar) : null;
        o.inCar = t.wanted >= 2 && (d > 20 || (!!tCar && Math.abs(tCar.v) > 2 && d > 5));
        const speed = o.inCar ? POLICE.carSpeed + Math.max(0, t.wanted - 2) * POLICE.carPerStar : POLICE.chaseSpeed + (t.wanted - 1) * POLICE.chasePerStar;
        // they only know where you are while they see you; otherwise they go where they saw you last
        if ((o.sees && d < POLICE.sightRange * 1.3) || o.lastX == null) { o.lastX = t.x; o.lastZ = t.z; }
        if (o.sees && d < 30 && !o.inCar) {
          const dx = t.x - o.x, dz = t.z - o.z;
          if (d > 0.6) {
            const step = Math.min(d - 0.5, speed * dt);
            let nx = o.x + (dx / d) * step, nz = o.z + (dz / d) * step;
            [nx, nz] = resolveCircle(collidersNear(this.city, nx, nz, 1.5), nx, nz, 0.35);
            o.x = nx; o.z = nz; o.ry = Math.atan2(dx, dz); moving = true;
          }
        } else {
          o.repathT -= dt;
          if (o.repathT <= 0 || !o.path) {
            o.repathT = 1.5;
            const gx = o.sees ? t.x : o.lastX, gz = o.sees ? t.z : o.lastZ;
            const from = nearestNode(this.city, o.x, o.z), to = nearestNode(this.city, gx, gz);
            const path = findPath(this.city, from, to);
            o.path = path ? [[o.x, o.z], ...path, [gx, gz]] : null; o.pi = 0;
          }
          moving = this.moveAlong(o, speed, dt);
          // reached the last place they saw you and you are gone: look around nearby
          if (!moving && !o.sees) {
            const [sx, sz] = this.city.nodes[this.pickNodeAround(nearestNode(this.city, o.x, o.z), 10, 35)];
            o.lastX = sx; o.lastZ = sz; o.repathT = 0;
          }
        }
        // 3 stars: tasers from a short distance (2 seconds without moving)
        if (!o.inCar && t.wanted >= 3 && !tCar && o.sees && d <= STUN.taserRange && this.time >= (o.taserT || 0)) {
          o.taserT = this.time + STUN.taserCooldown;
          this.stun(t, STUN.seconds);
          this.broadcast({ t: 'ev', k: 'zap', o: o.id, p: t.id });
        }
        // a driver can only be pulled out once the car stops
        const canArrest = !o.inCar && (!tCar || Math.abs(tCar.v) < 1.5);
        if (canArrest && d < POLICE.arrestRange + (tCar ? 1.4 : 0)) { o.arrestT += dt; if (o.arrestT >= POLICE.arrestTime) this.arrest(t); }
        else o.arrestT = Math.max(0, o.arrestT - dt);
        o.anim = moving ? 2 : 0;
      } else if (o.state === 'stakeout') {
        // called to a house alarm: jog over, then wait out front watching the door
        o.inCar = false;
        moving = this.moveAlong(o, POLICE.chaseSpeed * 0.75, dt);
        if (!moving) {
          if (o.watch) o.ry = Math.atan2(o.watch[0] - o.x, o.watch[1] - o.z);
          if (this.time >= (o.stakeUntil || 0)) {
            o.state = 'patrol'; o.watch = null;
            o.path = this.wanderPath(nearestNode(this.city, o.x, o.z)); o.pi = 0; o.path[0] = [o.x, o.z];
          }
        }
        o.anim = moving ? 2 : 0;
      } else {
        o.inCar = false;
        moving = this.moveAlong(o, POLICE.patrolSpeed, dt);
        if (!moving) {
          o.state = 'patrol';
          o.path = this.wanderPath(nearestNode(this.city, o.x, o.z)); o.pi = 0; o.path[0] = [o.x, o.z];
        }
        o.anim = moving ? 1 : 0;
        // officers notice people carrying hot packages
        for (const p of this.players.values()) {
          if (!p.hasPackage || p.scene !== 'city' || p.wanted >= 2) continue;
          const d = dist(o.x, o.z, p.x, p.z);
          if (d < 12 && this.rng.chance(dt * 0.3 * (1 + (p.contract ? (HACK_PACKAGES.find((x) => x.id === p.contract.pkg)?.risk ?? 2) * 0.5 : 0)))
            && !segmentBlocked(this.city, o.x, o.z, p.x, p.z)) {
            this.setWanted(p, 2, 'hack');
          }
        }
      }
    }
    // officers called in for a chase go back to their car when it is over and nobody is watching
    this.police = this.police.filter((o) => !o.temp || o.target || o.state === 'stakeout'
      || this.humans().some((p) => p.scene === 'city' && dist2(p.x, p.z, o.x, o.z) < 75 * 75));
    // patrols walk by the players now and then, so the police are part of the street life
    this.beatT -= dt;
    if (this.beatT <= 0) {
      this.beatT = this.rng.float(...POLICE.beatEvery);
      const people = this.humans().filter((p) => p.scene === 'city' && p.jailT <= 0);
      const idle = this.police.filter((o) => o.state === 'patrol' && !o.target);
      if (people.length && idle.length) {
        const p = this.rng.pick(people);
        const o = idle.sort((a, c) => dist2(a.x, a.z, p.x, p.z) - dist2(c.x, c.z, p.x, p.z))[Math.min(idle.length - 1, this.rng.int(0, 2))];
        const goal = this.pickNodeAround(nearestNode(this.city, p.x, p.z), 12, 45);
        const path = findPath(this.city, nearestNode(this.city, o.x, o.z), goal);
        if (path) { o.state = 'investigate'; o.path = [[o.x, o.z], ...path]; o.pi = 0; }
      }
    }
    // police look for hackers around the map
    this.investigateT -= dt;
    if (this.investigateT <= 0) {
      this.investigateT = this.rng.float(30, 55);
      const suspects = [...this.players.values()].filter((p) => p.scene === 'city' && !p.wanted && (p.hasPackage || this.bizOf(p)?.type === 'hacking'));
      if (suspects.length) {
        const s = this.rng.pick(suspects);
        const free = this.police.filter((o) => o.state === 'patrol').sort((a, c) => dist2(a.x, a.z, s.x, s.z) - dist2(c.x, c.z, s.x, s.z));
        if (free.length) {
          const o = free[0];
          const ang = this.rng.float(0, Math.PI * 2), r = this.rng.float(8, 25);
          const path = findPath(this.city, nearestNode(this.city, o.x, o.z), nearestNode(this.city, s.x + Math.cos(ang) * r, s.z + Math.sin(ang) * r));
          if (path) { o.state = 'investigate'; o.path = [[o.x, o.z], ...path]; o.pi = 0; }
        }
      }
    }
  }

  arrest(p) {
    const b = this.bizOf(p);
    const bigCaught = !!(p.contract?.big && p.contract.hacked); // caught with the loot of a big job
    const stars = Math.max(1, p.wanted || 1);
    let days = Math.max(1, p.crimeDays || 1);
    if (p.inCar) this.actCarOut(p);
    if (p.grabbing) this.releaseGrab(p);
    // whatever was stolen during the chase is confiscated
    const seized = Math.min(p.loot || 0, Math.max(0, p.money));
    p.money -= seized;
    p.today.crime = Math.max(0, p.today.crime - seized);
    p.today.seized = (p.today.seized || 0) + seized;
    this.sfx(p, 'arrest');
    this.cancelChannel(p);
    p.loot = 0; p.hasPackage = false; p.contract = null; p.wanted = 0; p.crimeDays = 0; p.escapeT = 0;
    p.pick = null; p.house = null;
    if (p.order && b) { const o = (b.orders || []).find((x) => x.id === p.order); if (o) o.state = 'wait'; }
    p.order = null;
    if (b?.rides) b.rides = b.rides.filter((r) => r.state !== 'aboard');
    this.releasePolice(p.id);
    if (b?.type === 'dealer') {
      // a dealer caught by the police is finished
      this.removeBusiness(b); p.bizId = null;
      p.eliminated = true; p.choseNew = false; p.elimReason = 'arrested';
      this.placeInCell(p);
      this.sendTo(p, { t: 'eliminated', reason: 'arrested' });
      this.toastAll('toast.dealerCaught', { n: p.name }, 'bad');
      this.stateDirty = true; p.meDirty = true;
      return;
    }
    let until = 0;
    if (p.lawyerShield) {
      p.lawyerShield = false;
      this.toast(p, 'toast.arrestedLawyer', {}, 'good');
      this.stateDirty = true; p.meDirty = true;
      return;
    }
    if (bigCaught && b) {
      if (b.branchId) {
        // the price of a big job gone wrong: one of your buildings is closed for good
        const br = this.biz.get(b.branchId);
        if (br) { this.kickQueue(br); this.biz.delete(br.id); }
        b.branchId = null;
        this.toast(p, 'toast.branchSeized', {}, 'bad');
        this.rateT = 0;
      } else {
        this.removeBusiness(b); p.bizId = null;
        p.eliminated = true; p.choseNew = false; p.elimReason = 'seized';
        this.placeInCell(p);
        this.sendTo(p, { t: 'eliminated', reason: 'seized' });
        this.toastAll('toast.bizSeized', { n: p.name }, 'bad');
        this.stateDirty = true; p.meDirty = true;
        return;
      }
    }
    if ((p.buffs.legal || 0) >= this.day) { days = Math.max(1, days - 2); delete p.buffs.legal; }
    until = this.day + days - 1;
    const fine = CRIME.fineBase + CRIME.finePerStar * stars;
    const paid = Math.min(fine, Math.max(0, p.money));
    p.money -= paid;
    p.debt = (p.debt || 0) + (fine - paid);
    p.today.fines = (p.today.fines || 0) + fine;
    if (b) {
      b.pausedUntil = Math.max(b.pausedUntil || 0, until);
      p.today.paused = true; // no quota on a day the police closed you down
      // people only find out when the police take the owner away (a balaclava keeps it quiet)
      if (this.type(b).kind === 'shop' && p.maskDay !== this.day) this.addReview(b, 1, 'r.arrested');
      this.kickQueue(b);
    }
    p.jailUntil = until;
    this.toast(p, 'toast.fined', { v: fine, c: seized }, 'bad');
    if (p.debt > 0) this.toast(p, 'toast.debt', { v: p.debt }, 'bad');
    p.jailT = 3;
    this.placeInCell(p);
    this.sendTo(p, { t: 'jail', days, until });
    this.stateDirty = true; p.meDirty = true;
  }

  /** Into a cell inside the station. */
  placeInCell(p) {
    const taken = new Set([...this.players.values()].filter((o) => o !== p && o.scene === 'jail').map((o) => o.cell));
    let k = 0;
    while (taken.has(k) && k < JAIL.cells - 1) k++;
    p.cell = k;
    if (p.inCar) this.actCarOut(p);
    const [x, z] = cellCenter(k);
    this.teleport(p, x, 0, z, 0, 'jail');
  }

  /** Released at the start of a day after the sentence (or when the night falls on its last day). */
  releaseFromJail(p) {
    p.jailUntil = 0;
    if (this.phase === 'day') { this.placeAtBusiness(p); this.spawnCarFor(p); } else this.placeInLobby(p);
    this.toast(p, 'toast.released', {}, 'good');
    p.meDirty = true; this.stateDirty = true;
  }

  updateWanted(dt) {
    for (const p of this.players.values()) {
      if (!p.wanted || p.scene !== 'city') continue;
      const b = this.bizOf(p);
      if (b?.type === 'thief' && insideBusiness(this.plotOf(b), p.x, p.z)) {
        // a thief who makes it back to the hideout is safe, and so is the money
        const v = p.loot;
        p.loot = 0; p.wanted = 0; p.crimeDays = 0;
        this.releasePolice(p.id);
        this.toast(p, 'toast.safe', { v }, 'good');
        if (v > 0) this.sfx(p, 'cash');
        this.stateDirty = true; p.meDirty = true;
        continue;
      }
      p.wantedT = (p.wantedT || 0) + dt;
      const seen = this.police.some((o) => o.target === p.id && o.sees);
      if (seen) p.spotted = true;
      // the escape clock only runs once an officer has seen you (or when they never find you at all)
      p.escapeT = seen || !p.spotted ? 0 : p.escapeT + dt;
      const lost = p.spotted && p.escapeT >= POLICE.escapeBase + POLICE.escapePerStar * p.wanted;
      const gaveUp = !p.spotted && p.wantedT >= POLICE.giveUpSeconds;
      if (lost || gaveUp) {
        p.wanted = 0; p.crimeDays = 0; p.loot = 0;
        this.releasePolice(p.id);
        this.toast(p, 'toast.escaped', {}, 'good');
        this.stateDirty = true; p.meDirty = true;
      }
      // keep enough officers on the case
      if (p.wanted && seen && this.rng.chance(dt * 0.25)) this.dispatchPolice(p);
    }
  }

  updateJail(dt) {
    for (const p of this.players.values()) {
      if (p.jailT > 0) { p.jailT -= dt; if (p.jailT <= 0) { p.jailT = 0; p.meDirty = true; } }
    }
  }

  makeOffer(p) {
    const hacker = this.bizOf(p)?.type === 'hacking';
    const r = this.rng.next();
    const pkg = r < 0.5 ? 'data' : r < 0.85 ? 'bank' : 'gov';
    const client = this.rng.pick(HACK_CLIENTS).id;
    const drop = this.rng.pick(this.city.drops).id;
    const reward = Math.round((E.hackReward(pkg, client, hacker, () => this.rng.next()) * this.jobMult(p)) / 10) * 10;
    return { id: this.newId('C'), pkg, client, drop, reward, days: E.hackPauseDays(pkg, client) };
  }

  /** How much more side jobs pay for this player (their business level in this game). */
  jobMult(p) {
    const b = this.bizOf(p);
    return E.jobLevelMult(b ? E.xpLevel(b.xp).level : 1);
  }

  refreshOffers(p) {
    if (p.bot) return;
    const n = this.bizOf(p)?.type === 'hacking' ? 3 : 1;
    while (p.offers.length < n) p.offers.push(this.makeOffer(p));
    p.meDirty = true;
  }

  updateOffers(dt) {
    for (const p of this.players.values()) {
      if (p.bot || p.scene !== 'city') continue;
      p.offerT -= dt;
      if (p.offerT > 0) continue;
      p.offerT = 70;
      const max = this.bizOf(p)?.type === 'hacking' ? 3 : 1;
      if (p.offers.length >= max) p.offers.shift();
      p.offers.push(this.makeOffer(p));
      if (this.bizOf(p)?.type === 'hacking') this.toast(p, 'toast.contractNew', {}, 'info');
      p.meDirty = true;
    }
  }

  // ------------------------------------------------------------------ replication
  broadcastSnap() {
    if (!this.conns.size) return;
    const pl = [];
    for (const p of this.players.values()) {
      if (!(p.connected || p.bot) || p.eliminated) continue;
      if (p.inVan && this.phase !== 'lobby') continue;
      const sc = p.scene === 'city' ? 1 : p.scene === 'jail' ? 2 : p.scene === 'house' ? 3 : 0;
      pl.push([p.id, round2(p.x), round2(p.y), round2(p.z), round2(p.ry), p.anim | 0, sc]);
      if (p.bot && p.anim === 4) p.anim = 0;
    }
    const nl = [];
    if (this.phase === 'day' || this.phase === 'pickup') {
      for (const n of this.npcs.values()) {
        let f = 0;
        if (n.state === 'counter') f |= 1;
        if (n.kind === 'boss') f |= 2;
        if (n.robbed) f |= 4;
        if (n.state === 'flee') f |= 8;
        if (n.job) f |= 16;
        nl.push([n.id, round2(n.x), round2(n.z), round2(n.ry), n.anim, f]);
      }
    }
    const ol = this.police.map((o) => [o.id, round2(o.x), round2(o.z), round2(o.ry), o.anim, o.inCar ? 1 : 0]);
    const vl = [...this.cars.values()].map((c) => [c.id, round2(c.x), round2(c.z), round2(c.ry), round2(c.v), Math.round(c.hp), c.driver ? 1 : 0]);
    this.broadcast({ t: 'snap', c: Math.round(this.clock * 10) / 10, p: pl, n: nl, o: ol, v: vl });
  }

  publicState() {
    return {
      t: 'state', phase: this.phase, day: this.day, clock: this.clock, host: this.hostPid,
      countdown: this.countdown == null ? null : Math.max(0, Math.ceil(this.countdown)), dayLength: this.dayLength,
      quota: E.quotaFor(this.day), fast: this.allJailed(),
      players: [...this.players.values()].filter((p) => p.connected || p.bot).map((p) => ({
        id: p.id, name: p.name, app: p.app, bot: p.bot, host: p.id === this.hostPid, bizId: p.bizId,
        eliminated: p.eliminated, inVan: p.inVan, wanted: p.wanted, scene: p.scene,
        bat: p.bat, inCar: p.inCar, stunned: this.time < p.stunUntil, grabbedBy: p.grabbedBy, jailed: p.scene === 'jail',
      })),
      cars: [...this.cars.values()].map((c) => ({ id: c.id, ownerId: c.ownerId, color: c.color, kind: c.kind, model: c.model || 'city', tune: normTune(this.players.get(c.ownerId)?.car?.tune) })),
      breakdowns: this.breakdownsPublic(),
      biz: [...this.biz.values()].filter((b) => !this.players.get(b.ownerId)?.pendingElim).map((b) => ({
        id: b.id, type: b.type, ownerId: b.ownerId, ownerName: this.players.get(b.ownerId)?.name || '?', plot: b.plot,
        level: b.level, decor: b.decor, priceMult: b.priceMult, cashier: b.cashier, guard: b.guard, alarm: b.alarm,
        pausedUntil: b.pausedUntil, ownerOnline: b.ownerOnline, robbedToday: b.robbedToday, robbing: !!b.robbery,
        price: playerPrice(b), branchOf: b.branchOf || null, branchId: b.branchId || null, xpLevel: E.xpLevel(b.xp).level, luxury: !!b.luxury, floors: b.floors || 1, courier: !!b.courier, courierOut: !!b.courierBusy,
      })),
    };
  }

  meState(p) {
    const b = this.bizOf(p);
    let biz = null;
    if (b) {
      const front = this.frontCustomer(b);
      biz = {
        id: b.id, register: b.register, reviews: b.reviews.slice(-40), rating: E.ratingOf(b.reviews), nReviews: b.reviews.length,
        front: front ? { npc: front.id, q: front.q, qp: b.type === 'taxi' ? 'q.taxi' : b.type === 'mechanic' ? 'q.mechanic' : 'q.generic', boss: front.kind === 'boss', wait: front.waitT, patience: front.patience } : null,
        queue: b.queue.length, heat: b.heat || 0, boosts: b.boosts,
        xp: { ...E.xpLevel(b.xp), total: b.xp || 0 }, receipts: b.receipts !== false, unprinted: b.unprinted || 0, luxury: !!b.luxury,
      };
    }
    return {
      t: 'me', money: p.money, wanted: p.wanted, loot: p.loot, hasPackage: p.hasPackage, contract: p.contract,
      offers: p.offers, channel: p.channel ? { kind: p.channel.kind, t: p.channel.t, total: p.channel.total, target: p.channel.target } : null,
      buffs: p.buffs, lawyerShield: p.lawyerShield, maskDay: p.maskDay, shoesDay: p.shoesDay, eliminated: p.eliminated,
      jail: p.jailT > 0, today: p.today, boughtFrom: p.boughtFrom, biz, debt: p.debt || 0, tokens: p.tokens || 0,
      elimReason: p.elimReason, inCar: p.inCar, carOwned: !!p.car, carColor: p.car?.color || null, carTune: p.car ? normTune(p.car.tune) : null, carModel: p.car ? p.car.model || 'city' : null, carUnlocked: !!p.car?.unlocked, carExhaust: p.car?.exhaust || 0, jobMult: this.jobMult(p), carKm: Math.round((p.car?.km || 0) * 100) / 100, car: (() => { const c = this.carOf(p); return c ? { id: c.id, hp: Math.round(c.hp), kind: c.kind } : null; })(),
      stun: Math.max(0, p.stunUntil - this.time), grabbedBy: p.grabbedBy, grabbing: p.grabbing, bat: p.bat,
      jailUntil: p.scene === 'jail' ? p.jailUntil : 0, jailed: p.scene === 'jail',
      ...this.jobsMe(p, b), bigOffer: p.bigOffer || null,
      dark: this.darkMe(p), pick: p.pick ? { pins: p.pick.pins, errors: p.pick.errors, need: p.pick.need } : null,
      house: p.scene === 'house' ? p.house : null, heist: this.heistMe(p),
    };
  }

  flush(dt) {
    this.stateT -= dt;
    if (this.stateDirty && this.stateT <= 0) {
      this.stateDirty = false; this.stateT = 0.2;
      this.broadcast(this.publicState());
    }
    for (const p of this.players.values()) {
      if (p.bot || !p.conn) continue;
      p.meT -= dt;
      if (p.channel || this.time < p.stunUntil) p.meDirty = true;
      if (p.meDirty && p.meT <= 0) {
        p.meDirty = false; p.meT = 0.2;
        this.sendTo(p, this.meState(p));
      }
    }
  }
}

/** What a player pays when buying from another player's business. */
export function playerPrice(b) {
  const t = BUSINESS_TYPES[b.type];
  if (t.price > 0) return E.unitPrice(b);
  if (t.kind === 'taxi') return 60;
  return t.kind === 'thief' ? 150 : 400;
}

Object.assign(GameServer.prototype, JobsMixin, HeistMixin);

export { LEVELS };
