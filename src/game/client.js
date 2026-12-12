// Game client: talks to the simulation (the host's own or a friend's), renders the lobby and the city,
// moves the local player and turns key presses into actions. Every game rule lives in sim/server.js.
import * as THREE from 'three';
import { NET_VERSION, BUSINESS_TYPES, DAY_START_MIN, DAY_END_MIN, STUN } from '../config.js';
import { generateCity, collidersNear, groundY, insideBusiness, plotToWorld, BIZ, upperColliders, upperCeiling } from '../sim/citygen.js';
import { jobTarget, carAction, footAction, holdOk, BreakdownView, branchRegister, unlockAction } from './jobsclient.js';
import { carStats } from '../sim/carstats.js';
import { EngineSound } from './enginesound.js';
import { LOBBY, lobbyColliders, lobbyCameraBoxes, insideVan, BAT_RACK } from '../sim/lobbylayout.js';
import { jailColliders, jailCameraBoxes, jailSeats, nearGate, insideJail, cellCenter } from '../sim/jaillayout.js';
import { JailView } from '../render/jailview.js';
import { HouseView } from '../render/houseview.js';
import { HOUSE_SPAWN, houseOrigin, houseIdAt, insideHouse, houseColliders as houseLayoutColliders, houseCameraBoxes } from '../sim/houselayout.js';
import { heistCityAction, heistHouseActions, heistBanner } from './heistclient.js';
import { LockpickUI } from '../ui/lockpick.js';
import { CrackUI } from '../ui/crack.js';
import { VehicleController } from './vehicle.js';
import { ChatUI } from '../ui/chat.js';
import { CityView } from '../render/cityview.js';
import { Character, npcAppearance, ANIM, jailOutfit } from '../render/character.js';
import { makeVan, makeCar, WHEEL_R } from '../render/props.js';
import { Controller, rayBoxes } from './controller.js';
import { Hud } from '../ui/hud.js';
import { LobbyUI } from '../ui/lobbyui.js';
import { Phone } from '../ui/phone.js';
import { CustomerDialog, SummaryUI, PauseMenu } from '../ui/dialogs.js';
import { Cutscene } from '../ui/cutscene.js';
import { MapRenderer } from '../ui/maprender.js';
import { BigMap } from '../ui/bigmap.js';
import { icon } from '../ui/icons.js';
import { h } from '../ui/dom.js';
import { t, tPool, onLanguageChange } from '../i18n.js';
import { formatMoney, angleLerp, angleDiff, clamp, damp } from '../util.js';
import { saveProfile } from '../storage.js';

const SEND_INTERVAL = 1 / 15;
const NPC_VIEW = 115;
const OUTLINE_DIST = 26;
const TAG_DIST = 38;
const MONEY_PARAMS = new Set(['v', 'p', 'c']);
const LOBBY_CEILING = 7.2;
const ease3 = (k) => 1 - Math.pow(1 - k, 3);
const easeIn = (k) => k * k;
const tmpV = new THREE.Vector3();
const SMOKE_GEO = new THREE.SphereGeometry(0.5, 8, 6);
const FLAME_GEO = (() => { const g = new THREE.ConeGeometry(0.16, 0.9, 10); g.rotateX(-Math.PI / 2); g.scale(3.2, 1, 1); return g; })();

function hashStr(s) { let x = 7; for (const ch of String(s)) x = (x * 31 + ch.charCodeAt(0)) | 0; return Math.abs(x); }
const ease = (k) => 1 - (1 - k) * (1 - k);

/** Frees the GPU memory of a subtree. Safe for shared resources too: three.js uploads them again if they are reused. */
export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { m.map?.dispose(); m.dispose(); }
  });
}

export class GameClient {
  constructor(app, { isHost = false } = {}) {
    this.app = app;
    this.isHost = isHost;
    this.engine = app.engine;
    this.input = app.input;
    this.audio = app.audio;
    this.link = null;
    this.myId = null;
    this.state = null;
    this.mine = null;
    this.phase = 'lobby';
    this.clock = DAY_START_MIN;
    this.clockSrv = DAY_START_MIN;
    this.clockAt = 0;
    this.dayLength = 420;
    this.room = { code: null, online: false, opening: isHost };
    this.myScene = 'lobby';
    this.view = null; // what is on screen: lobby | city | forest
    this.players = new Map();
    this.npcs = new Map();
    this.cops = new Map();
    this.city = null;
    this.cityView = null;
    this.map = null;
    this.vacantDoors = [];
    this.waiters = [];
    this.destroyed = false;
    this.sendT = 0;
    this.lastSent = '';
    this.idleSend = 0;
    this.holding = null;
    this.chLocal = null;
    this.nearOwnCounter = false;
    this.myRobbed = false;
    this.nearVan = false;
    this.inVan = false;
    this.insidePlot = null;
    this.ride = null;
    this.jailT = 0;
    this.pendingElimination = false;
    this.elimReason = null;
    this.pendingReport = null;
    this.pickup = null;
    this.vanSent = null;
    this.carMeshes = new Map();
    this.breakdowns = new BreakdownView(this);
    this.engineSound = new EngineSound(app.audio);
    this.upperCols = [];
    this.zaps = [];
    this.smokes = [];
    this.swingAnim = 0;
    this.music = null;
    this.boardT = 0;
    this.unlockAt = 0;
    this.lockOn = !!app.input.locked;
    this.lockedAt = 0;
    this.onQuit = null; // set by the app: ({ save, error }) => void

    // every in-game UI lives in one layer above the canvas
    this.ui = h('div.layer');
    app.uiRoot.append(this.ui);
    this.tagsEl = h('div.nametags');
    this.ui.append(this.tagsEl);
    this.hud = new Hud(this);
    this.lobbyUI = new LobbyUI(this);
    this.bigMap = new BigMap(this);
    this.chat = new ChatUI(this);
    this.jailBanner = h('div.jail-banner.hidden');
    this.heistBannerEl = h('div.jail-banner.heist-banner.hidden');
    this.dialog = new CustomerDialog(this);
    this.phone = new Phone(this);
    this.letterbox = h('div.overlay.clear.letterbox.hidden');
    this.lockHint = h('div.lockhint.hidden', icon('mouse'), ' ', t('lobby.clickToLook'));
    this.fadeEl = h('div.fade');
    this.ui.append(this.jailBanner, this.heistBannerEl, this.letterbox, this.lockHint, this.fadeEl);
    this.lockpick = new LockpickUI(this);
    this.crack = new CrackUI(this);
    this.summary = new SummaryUI(this);
    this.pause = new PauseMenu(this);
    this.cutscene = new Cutscene(this);
    this.hud.setVisible(false);
    this.lobbyUI.setVisible(false);

    // the world
    this.lobby = app.lobbyView;
    this.lobby.resetVan();
    this.lobbyCols = lobbyColliders();
    this.lobbyCamBoxes = [...this.lobbyCols, ...lobbyCameraBoxes()];
    this.ctrl = new Controller(this.input, this.engine.camera);
    this.vehicle = new VehicleController(this.input, this.engine.camera);
    this.jailView = new JailView();
    this.engine.scene.add(this.jailView.root);
    this.jailCols = jailColliders();
    this.jailCamBoxes = jailCameraBoxes();
    this.jailSeats = jailSeats();
    this.seat = null; // the bench / bunk we sit on in the station
    this.jailEnv = { colliders: () => [...this.jailCols, ...this.jailView.peopleBoxes()], ground: () => 0 };
    // the inside of a house on a big job (built when you get in)
    this.houseView = new HouseView();
    this.engine.scene.add(this.houseView.root);
    this.houseId = null;
    this.houseKey = '';
    this.houseCols = [];
    this.houseCamBoxes = [];
    this.houseEnv = { colliders: () => this.houseColliders(), ground: () => 0 };
    this.me = new Character(app.profile.appearance, { outline: true });
    this.me.root.visible = false;
    this.engine.scene.add(this.me.root);
    this.lobbyEnv = { colliders: () => this.lobbyCols, ground: () => 0 };
    this.cityEnv = { colliders: (x, z) => this.cityColliders(x, z, 3), ground: (x, z) => groundY(x, z) };
    this.offLang = onLanguageChange(() => this.onLanguage());
    this.input.onLockChange = (locked) => this.onLockChange(locked);
  }

  // ------------------------------------------------------------------ connection
  connect(link) {
    this.link = link;
    const p = this.app.profile;
    this.send({ t: 'hello', v: NET_VERSION, profile: { id: p.id, name: p.name, appearance: p.appearance } });
  }

  send(msg) { if (this.link && !this.destroyed) this.link.send(msg); }
  action(k, data = {}) { this.send({ t: 'a', k, ...data }); }

  /** Resolves 'ok' when the host accepted us, otherwise the reason (full, version, dup, timeout). */
  waitWelcome(ms = 9000) {
    if (this.myId) return Promise.resolve('ok');
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve('timeout'), ms);
      this.waiters.push((r) => { clearTimeout(timer); resolve(r); });
    });
  }

  resolveWaiters(r) { const w = this.waiters; this.waiters = []; for (const fn of w) fn(r); }

  setRoom(room) { this.room = room; this.updateBoard(); }

  onDisconnect() {
    if (this.destroyed) return;
    this.resolveWaiters('failed');
    this.onQuit?.({ error: t('net.hostLeft') });
  }

  quit(opts = {}) { this.onQuit?.(opts); }

  // ------------------------------------------------------------------ messages
  onMessage(msg) {
    if (this.destroyed || !msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'welcome': this.onWelcome(msg); break;
      case 'reject': this.resolveWaiters(msg.reason || 'failed'); break;
      case 'state': this.onState(msg); break;
      case 'me': this.onMe(msg); break;
      case 'chat': this.chat.add(msg); break;
      case 'snap': this.onSnap(msg); break;
      case 'tp': this.onTeleport(msg); break;
      case 'npcAdd': this.addNpc(msg); break;
      case 'npcDel': this.removeNpc(msg.id); break;
      case 'npcClear': for (const id of [...this.npcs.keys()]) this.removeNpc(id); break;
      case 'ev': this.onEvent(msg); break;
      case 'summary': this.onSummary(msg); break;
      case 'tokens':
        this.app.profile.tokens += msg.n | 0;
        saveProfile(this.app.profile);
        this.phone.refresh();
        break;
      case 'used': {
        const items = this.app.profile.items;
        if (items[msg.item] > 0) items[msg.item]--;
        saveProfile(this.app.profile);
        this.phone.refresh();
        break;
      }
      case 'jail': this.onJail(msg); break;
      case 'eliminated': this.elimReason = msg.reason || this.elimReason; this.vehicle.exit(); this.cutscene.showChoiceOnly(msg.reason); break;
      default: break;
    }
  }

  onWelcome(m) {
    this.myId = m.you;
    this.dayLength = m.dayLength || this.dayLength;
    this.saveName = m.saveName || '';
    if (!this.city || this.city.seed !== m.seed) this.buildCity(m.seed);
    this.resolveWaiters('ok');
  }

  buildCity(seed) {
    if (this.cityView) { this.breakdowns.clear(); this.cityView.root.removeFromParent(); disposeTree(this.cityView.root); }
    this.city = generateCity(seed);
    this.cityView = new CityView(this.city, { onHonk: () => this.audio.play('honk'), lampLights: this.engine.quality === 'low' ? 0 : 6 });
    this.cityView.root.visible = false;
    this.engine.scene.add(this.cityView.root);
    this.map = new MapRenderer(this.city);
    this.rideVan = makeVan();
    this.rideVan.visible = false;
    this.cityView.root.add(this.rideVan);
    if (this.state) this.syncCity();
    this.rideVan.visible = true;
    this.engine.prewarm(this.cityView.root);
    this.rideVan.visible = false;
  }

  onState(st) {
    const prev = this.state;
    this.state = st;
    this.phase = st.phase;
    this.dayLength = st.dayLength || this.dayLength;
    if (st.phase !== 'day') { this.clock = st.clock; this.clockSrv = st.clock; this.clockAt = 0; }
    this.syncCity();
    this.syncPlayers(st);
    this.syncCars(st);
    this.breakdowns.sync(st.breakdowns);
    const meP = st.players.find((p) => p.id === this.myId);
    const wasInVan = this.inVan;
    this.inVan = !!meP?.inVan && st.phase === 'lobby';
    if (this.inVan !== wasInVan) this.audio.play('door');
    if (prev && st.phase === 'lobby' && st.countdown != null && prev.countdown !== st.countdown) this.audio.play('beep');
    if (!prev || prev.phase !== st.phase) this.onPhase(prev ? prev.phase : null, st.phase);
    this.phone.refresh();
    this.updateBoard();
  }

  syncCity() {
    if (!this.cityView || !this.state) return;
    this.cityView.syncBusinesses(this.state.biz);
    const mb = this.myBiz();
    this.cityView.setMyBusiness(mb ? mb.plot : null);
    const used = new Set(this.state.biz.map((b) => b.plot));
    // shops with a second floor: stairs, landing, floor and walls upstairs
    this.upperCols = [];
    for (const b of this.state.biz) {
      if ((b.floors || 1) < 2) continue;
      const plot = this.city.plots[b.plot];
      this.upperCols.push({ x: plot.x, z: plot.z, cols: upperColliders(plot), plot: b.plot });
    }
    // empty shops keep their door shut
    this.vacantDoors = this.city.plots.filter((p) => !used.has(p.index)).map((p) => {
      const a = plotToWorld(p, -BIZ.doorHalf, BIZ.z1 - 0.3), b = plotToWorld(p, BIZ.doorHalf, BIZ.z1 + 0.3);
      return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]), h: BIZ.wallH };
    });
  }

  syncPlayers(st) {
    const ids = new Set();
    const icons = new Map(st.biz.map((b) => [b.ownerId, BUSINESS_TYPES[b.type].icon]));
    for (const p of st.players) {
      if (p.id === this.myId) continue;
      ids.add(p.id);
      let e = this.players.get(p.id);
      const app = p.jailed ? jailOutfit(p.app) : p.app;
      const key = JSON.stringify(app);
      if (!e) {
        const ch = new Character(app, { outline: true });
        ch.root.visible = false;
        this.engine.scene.add(ch.root);
        const tag = h('div.nametag');
        tag.style.display = 'none';
        this.tagsEl.append(tag);
        e = { id: p.id, ch, tag, x: 0, y: 0, z: 0, ry: 0, tx: 0, ty: 0, tz: 0, tr: 0, anim: 0, inCity: false, present: false, appKey: key, outline: true, tagText: '', tagShown: false };
        this.players.set(p.id, e);
      } else if (key !== e.appKey) {
        e.appKey = key;
        e.ch.setAppearance(app);
        e.outline = true;
      }
      e.name = p.name; e.wanted = p.wanted; e.inVan = p.inVan; e.bot = p.bot; e.eliminated = p.eliminated;
      e.icon = icons.get(p.id) || '';
      e.inCar = p.inCar; e.stunned = p.stunned; e.grabbedBy = p.grabbedBy;
      e.ch.setHeld(p.bat ? 'bat' : null);
      e.ch.setStunned(!!p.stunned);
    }
    for (const [id, e] of this.players) {
      if (!ids.has(id)) { e.ch.dispose(); e.tag.remove(); this.players.delete(id); }
    }
  }

  onSnap(s) {
    if (this.phase === 'day') { this.clockSrv = s.c; this.clockAt = performance.now(); }
    const seen = new Set();
    for (const [id, x, y, z, ry, anim, sc] of s.p) {
      if (id === this.myId) continue;
      const e = this.players.get(id);
      if (!e) continue;
      seen.add(id);
      const scene = sc === 1 ? 'city' : sc === 2 ? 'jail' : sc === 3 ? 'house' : 'lobby';
      const jump = !e.present || scene !== e.scene || Math.abs(e.x - x) + Math.abs(e.z - z) > 10;
      e.tx = x; e.ty = y; e.tz = z; e.tr = ry; e.anim = anim; e.scene = scene; e.inCity = scene === 'city'; e.present = true;
      if (jump) { e.x = x; e.y = y; e.z = z; e.ry = ry; }
    }
    for (const [id, x, z, ry, v, hp, drv] of s.v || []) {
      const c = this.carMeshes.get(id);
      if (!c) continue;
      if (this.vehicle.active && this.vehicle.id === id) { c.hp = this.vehicle.hp; continue; }
      const jump = Math.abs(c.x - x) + Math.abs(c.z - z) > 15;
      c.tx = x; c.tz = z; c.tr = ry; c.v = v; c.hp = hp; c.drv = !!drv;
      if (jump || !c.placed) { c.x = x; c.z = z; c.ry = ry; c.placed = true; }
    }
    for (const [id, e] of this.players) if (!seen.has(id)) e.present = false;
    for (const [id, x, z, ry, anim, flags] of s.n) {
      const n = this.npcs.get(id);
      if (!n) continue;
      n.tx = x; n.tz = z; n.tr = ry; n.anim = anim; n.flags = flags;
    }
    const cops = new Set();
    for (const [id, x, z, ry, anim, inCar] of s.o) {
      const o = this.cops.get(id) || this.makeCop(id, x, z);
      if (!o) continue;
      o.tx = x; o.tz = z; o.tr = ry; o.anim = anim;
      if (!!inCar !== o.inCar) { o.inCar = !!inCar; if (o.inCar) { o.x = x; o.z = z; } }
      cops.add(id);
    }
    for (const [id, o] of this.cops) if (!cops.has(id)) { o.ch.dispose(); if (o.car) { o.car.removeFromParent(); } this.cops.delete(id); }
  }

  addNpc(m) {
    if (this.npcs.has(m.id) || !this.cityView) return;
    const boss = m.kind === 'boss';
    const ch = new Character(npcAppearance(m.seed, boss ? 'boss' : 'ped'), { kind: boss ? 'boss' : 'npc', outline: true });
    ch.root.position.set(m.x, groundY(m.x, m.z), m.z);
    this.cityView.root.add(ch.root);
    this.npcs.set(m.id, { id: m.id, ch, x: m.x, z: m.z, ry: 0, tx: m.x, tz: m.z, tr: 0, anim: 0, flags: boss ? 2 : 0, outline: true });
  }

  removeNpc(id) {
    const n = this.npcs.get(id);
    if (!n) return;
    n.ch.dispose();
    this.npcs.delete(id);
  }

  makeCop(id, x, z) {
    if (!this.cityView) return null;
    const ch = new Character(npcAppearance(hashStr(id) + 77, 'police'), { kind: 'police', outline: true });
    this.cityView.root.add(ch.root);
    const o = { id, ch, x, z, ry: 0, tx: x, tz: z, tr: 0, anim: 0, outline: true, inCar: false, car: null };
    this.cops.set(id, o);
    return o;
  }

  /** Player cars (owned and taxis): meshes follow the snapshots; the one you drive follows you. */
  syncCars(st) {
    if (!this.cityView) return;
    const ids = new Set();
    for (const c of st.cars || []) {
      ids.add(c.id);
      const sig = JSON.stringify([c.color, c.kind, c.tune, c.model]);
      const old = this.carMeshes.get(c.id);
      if (old && old.sig === sig) continue;
      // new car, or a new paint job / new parts: rebuild the mesh where the old one was
      const mesh = makeCar(c.color, { taxi: c.kind === 'taxi', wheels: 'dynamic', iridescent: false, tune: c.tune, model: c.kind === 'taxi' ? 'city' : c.model });
      mesh.visible = !!old?.placed;
      this.cityView.root.add(mesh);
      if (old) { old.mesh.removeFromParent(); old.mesh = mesh; old.sig = sig; continue; }
      this.carMeshes.set(c.id, { id: c.id, ownerId: c.ownerId, kind: c.kind, mesh, sig, x: 0, z: 0, ry: 0, tx: 0, tz: 0, tr: 0, v: 0, hp: 100, placed: false, smokeT: 0 });
    }
    for (const [id, c] of this.carMeshes) {
      if (!ids.has(id)) { c.mesh.removeFromParent(); this.carMeshes.delete(id); if (this.vehicle.id === id) this.vehicle.exit(); }
    }
  }

  myCar() { for (const c of this.carMeshes.values()) if (c.ownerId === this.myId) return c; return null; }

  onMe(msg) {
    const prev = this.mine;
    this.mine = msg;
    this.meAt = performance.now();
    this.phone.refresh();
    // the lock overlay follows the host's pick; the crack panel follows the channel
    if (msg.pick) this.lockpick.sync(msg.pick);
    if (msg.channel?.kind === 'crack' && (!this.crack.open || this.crack.doneT > 0)) this.crack.show(msg.channel.target);
    if (prev?.contract?.big && msg.contract?.big && !prev.contract.vaultOpen && msg.contract.vaultOpen) this.crack.finish();
    // the host put us in (or out of) a car
    if (msg.inCar && !this.vehicle.active) {
      const c = this.carMeshes.get(msg.inCar);
      if (c) { this.vehicle.enter({ id: c.id, x: c.x, z: c.z, ry: c.ry, hp: c.hp }); this.audio.play('engine'); }
    } else if (!msg.inCar && this.vehicle.active) {
      this.vehicle.exit();
    }
    if ((msg.stun || 0) > 0 && !(prev?.stun > 0)) this.audio.play('hit');
    if (msg.grabbing && this.grabbingId !== msg.grabbing) this.grabbingId = msg.grabbing;
    if (!msg.grabbing) this.grabbingId = null;
  }

  onTeleport(m) {
    this.ctrl.teleport(m.x, m.y, m.z, m.ry);
    const changed = m.scene !== this.myScene;
    this.myScene = m.scene;
    if (m.scene === 'city' && this.ride) this.endRide();
    if (m.scene === 'lobby' && this.pickup) this.endPickup();
    if (changed) { this.phone.close(); this.dialog.close(); this.bigMap.close(); this.stopHold(); }
    this.lastSent = '';
    this.refreshView();
  }

  onEvent(m) {
    if (m.k === 'toast') this.toast(t(m.key, this.params(m.params)), m.kind);
    else if (m.k === 'sfx') this.audio.play(m.s);
    else if (m.k === 'swing') {
      const e = m.a === this.myId ? null : this.players.get(m.a);
      if (e) e.swingUntil = performance.now() + 350;
      this.audio.play(m.b ? 'hit' : 'swing');
    } else if (m.k === 'zap') this.addZap(m.o, m.p);
  }

  /** '#key' = translated word, '@key' = line from a translated pool, money values get formatted. */
  params(p) {
    const out = {};
    for (const [k, v] of Object.entries(p || {})) {
      if (typeof v === 'string' && v[0] === '#') out[k] = t(v.slice(1));
      else if (typeof v === 'string' && v[0] === '@') out[k] = tPool(v.slice(1), 0);
      else if (typeof v === 'number' && MONEY_PARAMS.has(k)) out[k] = formatMoney(v);
      else out[k] = v;
    }
    return out;
  }

  toast(text, kind = 'info') { this.hud.toast(text, kind); }

  /** The day is over: the report is shown in the lobby after the van has picked us up (or after the forest). */
  onSummary(m) {
    this.phone.close();
    this.dialog.close();
    this.bigMap.close();
    this.lobbyUI.closeSide();
    this.stopHold();
    if (this.pause.open) this.pause.hide();
    this.pendingReport = m;
    this.pendingElimination = !!m.reason;
    this.elimReason = m.reason || null;
    this.audio.play(m.reason ? 'error' : 'bell');
  }

  startElimination() {
    this.pendingElimination = false;
    this.summary.hide();
    this.phone.close();
    this.endRide();
    this.endPickup();
    this.cutscene.start(this.elimReason || 'bankrupt');
  }

  /** After "become a new businessman" in the forest: back in the lobby, show how the day went. */
  afterNewBusiness() {
    if (this.pendingReport) { const r = this.pendingReport; this.pendingReport = null; setTimeout(() => { if (!this.destroyed) this.summary.show(r); }, 600); }
  }

  onSummaryClosed() { this.relock(); }

  onJail(m) {
    this.phone.close();
    this.dialog.close();
    this.stopHold();
    this.jailT = 5;
    this.hud.bigText(['police', t('jail.title')], m.days > 0 ? t('hud.jailed', { d: m.until }) : '', 5000);
    this.fadeIn(0.9);
  }

  // ------------------------------------------------------------------ phases and views
  onPhase(prev, cur) {
    const st = this.state;
    if (cur === 'ride' && prev === 'lobby' && this.myScene === 'lobby' && !this.mine?.eliminated && !this.cutscene.active && !this.cutscene.choosing) {
      this.startRide();
    }
    if (cur === 'day') {
      this.endRide();
      this.summary.hide();
      const b = this.myBiz();
      if (b) this.hud.bigText(['sun', t('hud.day', { d: st.day })], [BUSINESS_TYPES[b.type].icon, t(`biz.${b.type}`)], 3000);
    }
    if (cur === 'pickup') { this.dialog.close(); this.stopHold(); this.startPickup(); }
    if (cur === 'lobby') {
      this.endRide();
      this.endPickup();
      this.lobby.resetVan();
      this.vanSent = null;
      if (this.pendingElimination && !this.cutscene.active) this.startElimination();
      else if (this.pendingReport && prev) { const r = this.pendingReport; this.pendingReport = null; this.summary.show(r); }
      if (prev && !this.cutscene.active) this.hud.bigText(['sunrise', t('hud.day', { d: st.day })], t('lobby.nextDay', { d: st.day }), 2600);
    }
  }

  onSceneChanged() {
    if (this.destroyed) return;
    this.view = null;
    this.refreshView();
  }

  refreshView() {
    if (this.destroyed) return;
    let v = this.myScene;
    if (this.cutscene.active) v = 'forest';
    else if (this.ride) v = this.ride.stage;
    else if (this.pickup) v = 'city';
    if (v !== this.view) {
      const prev = this.view;
      this.view = v;
      this.lobby.root.visible = v === 'lobby';
      if (this.cityView) this.cityView.root.visible = v === 'city';
      this.jailView.root.visible = v === 'jail';
      this.houseView.root.visible = v === 'house';
      if (v === 'lobby') { this.engine.setPreset('lobby'); this.engine.setFog(30, 120); }
      if (v === 'jail') { this.engine.setPreset('station'); this.engine.setFog(40, 160); }
      if (v === 'house') { this.showHouse(); this.engine.setPreset('house'); this.engine.setFog(40, 120); }
      if (v !== 'house') { this.crack.hide(); }
      if (v !== 'jail') this.seat = null;
      // the orange jumpsuit while inside
      if ((v === 'jail') !== (prev === 'jail')) {
        const app = this.app.profile.appearance;
        this.me.setAppearance(v === 'jail' ? jailOutfit(app) : app);
      }
      this.engine.setPost(true); // bloom, grade and (high quality) ambient occlusion everywhere
      if (prev && v !== 'forest' && prev !== 'forest' && !this.ride && !this.pickup) this.fadeIn(0.6);
    }
    const play = (v === 'lobby' || v === 'city' || v === 'jail' || v === 'house') && !this.ride && !this.pickup;
    this.hud.setVisible(play);
    this.hud.el.classList.toggle('in-lobby', v === 'lobby');
    this.lobbyUI.setVisible(play && v === 'lobby');
    this.tagsEl.classList.toggle('hidden', !play);
    if (!play) { this.phone.close(); this.bigMap.close(); this.hud.setPrompts([], null); }
    if (v !== 'city' && this.lockpick.open) this.lockpick.close();
  }

  fade(opacity, sec = 0) {
    this.fadeEl.style.transition = sec ? `opacity ${sec}s` : 'none';
    this.fadeEl.style.opacity = String(opacity);
  }

  fadeIn(sec = 0.6) {
    const f = this.fadeEl;
    f.style.transition = 'none';
    f.style.opacity = '1';
    void f.offsetWidth; // restart the transition
    f.style.transition = `opacity ${sec}s`;
    f.style.opacity = '0';
  }

  // ------------------------------------------------------------------ the van ride into town
  startRide() {
    this.phone.close();
    this.dialog.close();
    this.lobbyUI.closeSide();
    this.stopHold();
    this.ride = { stage: 'lobby', t: 0, t2: 0, acc: 0, acc2: 0, depart: 0, fading: false, t0: performance.now() };
    this.lobby.resetVan(); // whatever happened before, the van leaves from its bay
    this.me.root.visible = false;
    this.letterbox.classList.remove('hidden');
    this.audio.play('go');
    this.audio.play('engine');
    this.refreshView();
    if (this.pause.open) this.pause.hide();
  }

  updateRide(dt) {
    const r = this.ride, cam = this.engine.camera;
    // The cinematic keeps its own clock: a slow frame (shaders compiling at the start of a new game, the city
    // loading) must not skip the van leaving, yet it never falls more than a second behind the host's ride.
    r.acc += dt;
    r.t = Math.max(r.acc, (performance.now() - r.t0) / 1000 - 1);
    if (r.stage === 'lobby') {
      r.depart = Math.min(1, r.t / 2.8);
      const v = this.lobby.van.position;
      // from behind, a little to the side: the van pulls away through the doorway into the street outside
      const k = Math.min(1, r.t / 2.8);
      cam.position.set(6 + 1.5 * k, 3.6 - 0.6 * k, -8 + 6 * k);
      cam.lookAt(v.x, 1.4, Math.min(v.z + 3, 30));
      this.engine.follow(0, 0, 0);
      if (r.t > 2.3 && !r.fading) { r.fading = true; this.fade(1, 0.45); }
      if (r.t >= 2.85) this.rideToCity();
      return;
    }
    // The first city frame can take a while (the GPU meets the city for the first time): the van's clock starts on
    // the frame after it, so the drive isn't over before it is on screen, and the camera snaps behind the van.
    r.cityFrames = (r.cityFrames || 0) + 1;
    if (r.cityFrames === 2) { r.c0 = performance.now(); r.acc2 = 0; this.fade(0, 0.6); } else if (r.cityFrames > 2) r.acc2 += dt;
    r.t2 = r.cityFrames < 2 ? 0 : Math.max(r.acc2, (performance.now() - r.c0) / 1000 - 1);
    const k = ease(Math.min(1, r.t2 / 3.4));
    const x = r.ax + (r.bx - r.ax) * k, z = r.az + (r.bz - r.az) * k;
    const van = this.rideVan;
    van.position.set(x, 0, z);
    van.rotation.y = r.ry;
    for (const w of van.userData.wheels || []) w.rotation.x += dt * 12 * (1 - k);
    const dx = Math.sin(r.ry), dz = Math.cos(r.ry);
    tmpV.set(x - dx * 9.5 + dz * 3.5, 5.2, z - dz * 9.5 - dx * 3.5);
    if (r.cityFrames <= 2) cam.position.copy(tmpV);
    else cam.position.lerp(tmpV, Math.min(1, dt * 3));
    // aimed over the van's roof: the van sits in the lower part of the picture, clear of the title
    cam.lookAt(x + dx * 7, 3.3, z + dz * 7);
    this.engine.follow(x, 0, z);
  }

  rideToCity() {
    const r = this.ride;
    r.stage = 'city';
    r.t2 = 0;
    r.c0 = performance.now();
    const b = this.myBiz();
    const plot = this.city.plots[b ? b.plot : 0];
    // the van comes down the road in front of the shop (near lane, plot-local z = 15)
    const [ax, az] = plotToWorld(plot, -55, 15);
    const [bx, bz] = plotToWorld(plot, -4, 15);
    Object.assign(r, { ax, az, bx, bz, ry: Math.atan2(bx - ax, bz - az), cityFrames: 0 });
    this.rideVan.visible = true;
    this.refreshView();
    this.hud.bigText(['van', t('ride.title')], b ? [BUSINESS_TYPES[b.type].icon, t(`biz.${b.type}`)] : '', 0);
  }

  endRide() {
    if (!this.ride) return;
    this.ride = null;
    if (this.rideVan) this.rideVan.visible = false;
    this.letterbox.classList.add('hidden');
    this.hud.hideBig();
    this.ctrl.snapCamera = true;
    this.refreshView();
    this.fadeIn(0.5);
  }

  // ------------------------------------------------------------------ 20:00: the van picks us up in front of the shop
  startPickup() {
    if (this.pickup) return;
    this.phone.close(); this.dialog.close(); this.bigMap.close(); this.lobbyUI.closeSide(); this.stopHold();
    if (this.pause.open) this.pause.hide();
    const plotIdx = this.pendingReport?.plot ?? this.myBiz()?.plot;
    const out = !!this.pendingReport?.reason;
    this.input.unlock();
    if (plotIdx == null || this.myScene !== 'city' || !this.city || !this.rideVan) {
      // nothing to show (no shop): just fade to black and wait for the lobby
      this.pickup = { simple: true, t: 0 };
      this.fade(1, 0.8);
      this.refreshView();
      return;
    }
    const plot = this.city.plots[plotIdx];
    const P = (x, z) => plotToWorld(plot, x, z);
    this.pickup = { t: 0, t0: performance.now(), plot, P, out, ready: false, door: 0, walk: 0, hidden: false, ry: plot.rot - Math.PI / 2 };
    this.letterbox.classList.remove('hidden');
    this.fade(1, 0.3);
    this.refreshView();
  }

  updatePickup(dt) {
    const pk = this.pickup, cam = this.engine.camera;
    pk.t = pk.t0 ? (performance.now() - pk.t0) / 1000 : pk.t + dt;
    if (pk.simple) return;
    const { P } = pk, T = pk.t;
    const van = this.rideVan;
    if (!pk.ready && T >= 0.32) {
      // behind the black screen: the player waits in front of the shop, the van appears down the road
      pk.ready = true;
      van.visible = true;
      this.me.root.visible = true;
      this.fade(0, 0.5);
      this.hud.bigText(['moon', t('pickup.title')], pk.out ? t('pickup.forest') : t('pickup.sub'), 0);
      this.audio.play('engine');
    }
    if (!pk.ready) return;
    // van: drives in and stops with its sliding door facing the shop, waits, then leaves
    let vx;
    if (T < 3.3) vx = 40 + (0.6 - 40) * ease3(Math.min(1, (T - 0.32) / 2.98));
    else if (T < 6.2) vx = 0.6;
    else vx = 0.6 - 42 * easeIn(Math.min(1, (T - 6.2) / 1.8));
    const [wx, wz] = P(vx, 14.6);
    van.position.set(wx, 0, wz);
    van.rotation.y = pk.ry;
    const rolling = T < 3.3 || T > 6.2;
    for (const w of van.userData.wheels || []) w.rotation.x += dt * (rolling ? 10 : 0);
    // the sliding door opens, the player walks in, the door closes
    const want = T > 3.3 && T < 5.7 ? 1 : 0;
    pk.door += (want - pk.door) * Math.min(1, dt * 6);
    if (van.userData.door) van.userData.door.position.z = van.userData.doorZ - pk.door * 1.55;
    const k = Math.min(1, Math.max(0, (T - 3.7) / 1.7));
    const [ax, az] = P(0, 8.2), [bx, bz] = P(0, 13.2);
    const me = this.me.root;
    me.position.set(ax + (bx - ax) * k, 0.12, az + (bz - az) * k);
    me.rotation.y = Math.atan2(bx - ax, bz - az);
    this.me.update(dt, k > 0 && k < 1 ? ANIM.walk : ANIM.idle);
    if (k >= 1 && !pk.hidden) { pk.hidden = true; me.visible = false; this.audio.play('door'); }
    if (T > 7.2 && !pk.fading) { pk.fading = true; this.fade(1, 0.5); }
    // camera on the pavement a few metres up the street: the shop door, the pavement and the van all in frame
    const [cx, cz] = P(-11, 10.8), [lx, lz] = P(0.6, 11.2);
    cam.position.set(cx, 2.4, cz);
    cam.lookAt(lx, 1.5, lz);
    this.engine.follow(lx, 0, lz);
  }

  endPickup() {
    if (!this.pickup) return;
    this.pickup = null;
    if (this.rideVan) {
      this.rideVan.visible = false;
      if (this.rideVan.userData.door) this.rideVan.userData.door.position.z = this.rideVan.userData.doorZ;
    }
    this.letterbox.classList.add('hidden');
    this.hud.hideBig();
    this.ctrl.snapCamera = true;
    this.refreshView();
    this.fadeIn(0.6);
  }

  // ------------------------------------------------------------------ helpers used by the UI modules
  myBiz() { return this.state?.biz.find((b) => b.ownerId === this.myId) || null; }

  myName() {
    const p = this.state?.players.find((x) => x.id === this.myId);
    return p?.name || this.app.profile.name || 'Player';
  }

  applyMyAppearance() {
    const p = this.app.profile;
    this.me.setAppearance(p.appearance);
    this.action('app', { app: p.appearance, name: p.name });
  }

  anyUiOpen() {
    return this.phone.open || this.dialog.open || this.pause.open || this.summary.open || this.lobbyUI.open
      || this.cutscene.active || this.cutscene.choosing || this.chat.open || !!this.lockpick?.open;
  }

  isFrozen() {
    return this.dialog.open || this.pause.open || this.summary.open || this.lobbyUI.open || !!this.pickup || this.lockpick.open
      || this.cutscene.choosing || !!this.mine?.jail || this.jailT > 0 || (!!this.mine?.eliminated && this.myScene === 'city');
  }

  relock() {
    if (this.destroyed || this.anyUiOpen() || this.ride) return;
    if (this.view === 'lobby' || this.view === 'city' || this.view === 'jail' || this.view === 'house') this.input.lock();
  }

  onChatClosed() { this.relock(); }
  onSideClosed() { this.relock(); }
  onPhoneClosed() { this.relock(); }
  onDialogClosed() { this.relock(); }
  onPauseClosed() { this.relock(); }

  onLockChange(locked) {
    if (this.destroyed) return;
    const now = performance.now();
    const was = this.lockOn;
    this.lockOn = locked;
    if (locked) { this.lockedAt = now; return; }
    // Chromium can report "unlocked" again while already unlocked (e.g. while a new lock is being granted)
    if (!was) return;
    this.unlockAt = now;
    // Esc while playing in town frees the mouse: show the pause menu (but not when a lock bounced right away)
    const held = now - (this.lockedAt || 0) > 600;
    if (held && (this.view === 'city' || this.view === 'jail' || this.view === 'house') && this.phase === 'day' && !this.ride && !this.anyUiOpen()) this.pause.show();
  }

  openSide(kind) {
    if (kind === 'wardrobe') this.lobbyUI.openWardrobe();
    else this.lobbyUI.openShop();
    this.input.unlock();
  }

  openDialog() {
    const f = this.mine?.biz?.front;
    if (!f) return;
    this.dialog.show(f);
    this.input.unlock();
  }

  updateBoard() {
    const st = this.state;
    if (!st) return;
    this.lobby.updateBoard({
      code: this.room.code, online: this.room.online, day: st.day, countdown: st.phase === 'lobby' ? st.countdown : null,
      players: st.players.map((p) => ({ name: p.name, bot: p.bot, host: p.host, inVan: p.inVan, eliminated: p.eliminated })),
    });
  }

  onLanguage() {
    if (this.destroyed) return;
    this.lobby.refreshLabels();
    this.jailView.refreshLabels();
    this.lobby.boardKey = null;
    this.updateBoard();
    this.syncCity();
    this.hud.lastKey = ''; this.hud.hk = null; this.hud.extraKey = null; this.hud.wk = null;
    this.lobbyUI.key = '';
    if (this.phone.open) this.phone.render();
    this.lockHint.replaceChildren(icon('mouse'), ' ', t('lobby.clickToLook'));
  }

  cityColliders(x, z, r) {
    const out = collidersNear(this.city, x, z, r);
    for (const c of this.cityView.carColliders(x, z, r + 4)) out.push(c);
    for (const d of this.vacantDoors) if (x > d.x0 - r && x < d.x1 + r && z > d.z0 - r && z < d.z1 + r) out.push(d);
    for (const u of this.upperCols) if (Math.abs(u.x - x) < r + 16 && Math.abs(u.z - z) < r + 16) out.push(...u.cols);
    this.breakdowns.colliders(x, z, r, out);
    // players' cars: three small blocks along the body, so any heading works
    for (const c of this.carMeshes.values()) {
      if (!c.placed || (this.vehicle.active && this.vehicle.id === c.id)) continue;
      if (Math.abs(c.x - x) > r + 3 || Math.abs(c.z - z) > r + 3) continue;
      const fx = Math.sin(c.ry), fz = Math.cos(c.ry);
      for (const off of [-1.35, 0, 1.35]) {
        const bx = c.x + fx * off, bz = c.z + fz * off;
        out.push({ x0: bx - 0.8, z0: bz - 0.8, x1: bx + 0.8, z1: bz + 0.8, h: 1.5 });
      }
    }
    return out;
  }

  doorBox(plot) {
    const a = plotToWorld(plot, -BIZ.doorHalf, BIZ.z1 - 0.2), b = plotToWorld(plot, BIZ.doorHalf, BIZ.z1 + 0.2);
    return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]), h: BIZ.wallH };
  }

  /** Camera-only: the ceiling of a shop, so the camera stays inside under the roof. */
  ceilingBox(plot) {
    const a = plotToWorld(plot, BIZ.x0, BIZ.z0), b = plotToWorld(plot, BIZ.x1, BIZ.z1);
    return { x0: Math.min(a[0], b[0]), z0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), z1: Math.max(a[1], b[1]), y0: BIZ.wallH - 0.45, h: BIZ.wallH + 4 };
  }

  plotAt(x, z) {
    for (const p of this.city.plots) {
      if (Math.abs(p.x - x) < 14 && Math.abs(p.z - z) < 14 && insideBusiness(p, x, z, 0.4)) return p.index;
    }
    return null;
  }

  // ------------------------------------------------------------------ per frame
  frame(dt) {
    if (this.destroyed || !this.myId) return;
    if (this.engineSound.on && (!this.vehicle.active || this.view !== 'city')) this.engineSound.stop();
    this.handleKeys();
    this.tickClock();
    if (this.cutscene.active) {
      this.cutscene.update(dt);
    } else {
      if (this.pickup) this.updatePickup(dt);
      else if (this.ride) this.updateRide(dt);
      else this.updatePlayer(dt);
      this.updateEntities(dt);
      this.updateWorld(dt);
      this.updateInteractions();
      this.updateTags();
    }
    if (this.jailT > 0) this.jailT -= dt;
    this.dialog.update();
    this.bigMap.update(dt);
    this.phone.tick(dt);
    if (this.view === 'city' || this.view === 'lobby' || this.view === 'jail' || this.view === 'house') this.hud.update(dt);
    this.chat.update();
    this.updateJailBanner();
    this.updateHeistBanner();
    // the lock overlay follows the host's pick (opened once nothing else is on screen)
    const pk = this.mine?.pick;
    if (pk && !this.lockpick.open && performance.now() > this.lockpick.suppressUntil && !this.anyUiOpen() && this.view === 'city') this.lockpick.show(pk);
    else if (!pk && this.lockpick.open) this.lockpick.close();
    this.lockpick.update(dt);
    this.crack.update(dt, this.view === 'house' ? this.crackProgress : null);
    if (this.view === 'lobby' && !this.ride) this.lobbyUI.update();
    this.boardT -= dt;
    if (this.boardT <= 0) { this.boardT = 0.5; this.updateBoard(); }
    this.updateMusic();
    const wantLock = !this.anyUiOpen() && !this.ride && !this.pickup && (this.view === 'lobby' || this.view === 'city' || this.view === 'jail' || this.view === 'house');
    this.input.wantLock = wantLock;
    this.lockHint.classList.toggle('hidden', !wantLock || this.input.locked);
  }

  handleKeys() {
    const inp = this.input;
    if (inp.hit('KeyM') && this.myScene === 'city' && this.view === 'city' && !this.ride && !this.pickup && !this.cutscene.active && !this.dialog.open && !this.pause.open && !this.summary.open) {
      this.bigMap.toggle();
    }
    if (this.lockpick.open && inp.hit('Space')) this.lockpick.press();
    if (inp.hit('Escape') && this.lockpick.open) this.lockpick.quit();
    else if (inp.hit('Escape') && performance.now() - this.unlockAt > 300) {
      if (this.dialog.open) { /* the dialog closes itself */ }
      else if (this.bigMap.open) this.bigMap.close();
      else if (this.phone.open) this.phone.close();
      else if (this.lobbyUI.open) this.lobbyUI.closeSide();
      else if (this.pause.open) this.pause.hide();
      else if (this.canPause()) { this.pause.show(); }
    }
    if (inp.hit('Tab') && this.canPhone()) {
      if (this.phone.open) this.phone.close();
      else { this.phone.show(); this.input.unlock(); }
    }
    if ((inp.hit('KeyT') || inp.hit('Enter')) && !this.chat.open && this.canPause() && !this.anyUiOpen()) {
      this.chat.show();
      this.stopHold();
    }
    if (inp.wasPressed('Mouse0') && this.mine?.bat && this.view === 'lobby' && this.input.locked && !this.anyUiOpen() && !(this.mine.stun > 0)) {
      if (performance.now() > this.swingAnim + 450) {
        this.swingAnim = performance.now() + 350;
        this.action('swing');
      }
    }
  }

  canPause() {
    return !this.cutscene.active && !this.cutscene.choosing && !this.summary.open && !this.ride && !this.pickup && (this.view === 'lobby' || this.view === 'city' || this.view === 'jail' || this.view === 'house');
  }

  canPhone() {
    return this.canPause() && !this.dialog.open && !this.pause.open && !this.lobbyUI.open && !this.mine?.eliminated && this.jailT <= 0
      && this.myScene !== 'jail' && !(this.mine?.stun > 0) && !this.mine?.grabbedBy && !this.lockpick.open;
  }

  tickClock() {
    if (this.phase === 'day' && this.clockAt) {
      const rate = (DAY_END_MIN - DAY_START_MIN) / this.dayLength;
      this.clock = Math.min(DAY_END_MIN, this.clockSrv + Math.min(1.5, (performance.now() - this.clockAt) / 1000) * rate);
    }
  }

  /** Sitting in the station: the body snaps onto the seat until you stand up (E) or walk away. */
  sitDown(seat) {
    this.seat = { ...seat, from: { x: this.ctrl.pos.x, z: this.ctrl.pos.z } };
    this.ctrl.pos.set(seat.x, seat.y - this.me.sitHip, seat.z);
    this.ctrl.ry = seat.ry;
    this.ctrl.vy = 0;
  }

  standUp() {
    if (!this.seat) return;
    const s = this.seat;
    this.seat = null;
    // back to where we stood before sitting down (always free floor)
    this.ctrl.pos.set(s.from.x, 0, s.from.z);
  }

  seatTaken(seat) {
    for (const e of this.players.values()) if (e.present && e.scene === 'jail' && Math.hypot(e.x - seat.x, e.z - seat.z) < 0.35) return true;
    return false;
  }

  updatePlayer(dt) {
    const ctrl = this.ctrl, me = this.mine, st = this.state;
    const inCity = this.myScene === 'city';
    ctrl.frozen = this.isFrozen();
    let mult = 1;
    if (inCity && me && st) {
      const d = st.day, b = me.buffs || {};
      if (me.shoesDay === d) mult *= 1.3;
      if ((b.usedcar || 0) >= d) mult *= 1.4;
      if ((b.healthyfood || 0) >= d) mult *= 1.15;
      if ((b.fitness || 0) >= d) mult *= 1.25;
      if ((b.ride || 0) >= d) mult *= 1.2;
    }
    ctrl.speedMult = Math.min(2.2, mult);
    if (this.vehicle.active && inCity) { this.updateDriving(dt); return; }
    const inJail = this.myScene === 'jail';
    const inHouse = this.myScene === 'house';
    if (inHouse) this.houseId = me?.house ?? houseIdAt(ctrl.pos.x, ctrl.pos.z);
    const stunned = (me?.stun || 0) > 0;
    const grabbedBy = me?.grabbedBy && this.players.get(me.grabbedBy);
    if (stunned || grabbedBy) ctrl.frozen = true;
    if (this.seat && (!inJail || ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'].some((k) => this.input.isDown(k)))) this.standUp();
    if (this.seat) ctrl.frozen = true;
    const { moving } = ctrl.update(dt, inCity ? this.cityEnv : inJail ? this.jailEnv : inHouse ? this.houseEnv : this.lobbyEnv);
    if (this.seat) { ctrl.pos.set(this.seat.x, this.seat.y - this.me.sitHip, this.seat.z); ctrl.ry = this.seat.ry; ctrl.vy = 0; ctrl.anim = ANIM.sit; }
    // nobody walks out through a wall: back to the cell if we ever end up outside the station
    if (inJail && !insideJail(ctrl.pos.x, ctrl.pos.z)) { const [cx, cz] = cellCenter(me?.cell || 0); ctrl.teleport(cx, 0, cz, 0); }
    // the same inside a house: back to the front door
    if (inHouse && this.houseId != null) {
      const [ox, oz] = houseOrigin(this.houseId);
      if (!insideHouse(ctrl.pos.x - ox, ctrl.pos.z - oz) || ctrl.pos.y < -2) ctrl.teleport(ox + HOUSE_SPAWN[0], 0, oz + HOUSE_SPAWN[1], HOUSE_SPAWN[2]);
    }
    if (ctrl.jumped) { ctrl.jumped = false; this.audio.play('jump'); }
    ctrl.landed = false;
    if (!moving && ctrl.grounded && (me?.channel || this.dialog.open)) ctrl.anim = ANIM.interact;
    if (grabbedBy) {
      // carried in front of whoever grabbed us
      const fx = Math.sin(grabbedBy.ry), fz = Math.cos(grabbedBy.ry);
      ctrl.pos.set(grabbedBy.x + fx * 0.85, grabbedBy.y + 0.3, grabbedBy.z + fz * 0.85);
      ctrl.ry = grabbedBy.ry + Math.PI;
      ctrl.anim = ANIM.grabbed;
    } else if (stunned) ctrl.anim = ANIM.stunned;
    else if (me?.grabbing) ctrl.anim = ANIM.carry;
    if (performance.now() < this.swingAnim) ctrl.anim = ANIM.swing;
    // the lobby van: walking in or out of it is how you get on board
    if (!inCity && st?.phase === 'lobby' && me && !me.eliminated) {
      const inside = insideVan(ctrl.pos.x, ctrl.pos.y, ctrl.pos.z);
      if (inside !== this.vanSent) { this.vanSent = inside; this.action('van', { in: inside }); }
    }
    this.insidePlot = inCity && this.city ? this.plotAt(ctrl.pos.x, ctrl.pos.z) : null;
    if (inHouse) this.houseColliders();
    const camBoxes = inCity ? this.cityColliders(ctrl.pos.x, ctrl.pos.z, ctrl.dist + 2) : inJail ? this.jailCamBoxes : inHouse ? this.houseCamBoxes : this.lobbyCamBoxes;
    // inside a shop the camera stays inside too (the open door counts as a wall for the camera) and under the ceiling
    if (this.insidePlot != null) {
      const plot = this.city.plots[this.insidePlot];
      if (ctrl.pos.y > 3) camBoxes.push(upperCeiling(plot));
      else camBoxes.push(this.doorBox(plot), this.ceilingBox(plot));
    }
    ctrl.updateCamera(dt, (o, d, max) => rayBoxes(o, d, max, camBoxes));
    const cam = this.engine.camera;
    if (!inCity && cam.position.y > LOBBY_CEILING) { cam.position.y = LOBBY_CEILING; cam.lookAt(ctrl.camLook); }
    this.me.root.position.copy(ctrl.pos);
    this.me.root.rotation.y = ctrl.ry;
    this.me.setHeld(me?.bat ? 'bat' : me?.order ? 'box' : null);
    this.me.setStunned(stunned);
    this.me.update(dt, ctrl.anim);
    // hide our own body when the camera is squeezed against it (small rooms, behind the counter)
    this.me.root.visible = this.view === this.myScene && !ctrl.first && ctrl.camDist > 1.2;
    this.sendPosition(dt);
  }

  /** Driving our car: local physics, chase camera, the host gets the car's position. */
  updateDriving(dt) {
    const v = this.vehicle, ctrl = this.ctrl;
    const frozen = this.anyUiOpen() || (this.mine?.stun || 0) > 0;
    const before = v.hp;
    v.boost = (this.mine?.buffs?.tuneup || 0) >= (this.state?.day || 0) ? 1.1 : 1;
    v.stats = carStats(this.mine?.carTune, this.mine?.carModel, this.mine?.carUnlocked);
    v.model = this.mine?.carModel || 'city';
    v.update(dt, (x, z, r) => this.cityColliders(x, z, r), frozen);
    if (v.nitroStarted) { v.nitroStarted = false; this.audio.play('nitro'); }
    // engine sound in sync with the revs; pops and flames from a full exhaust at the limiter
    const ex = this.mine?.carExhaust || 0;
    this.engineSound.start(v.model, ex);
    this.engineSound.update(v.rpm, v.throttle, v.limiter);
    this.popT = (this.popT || 0) - dt;
    if (ex >= 1 && ((v.limiter && ex >= 2) || v.lifted) && this.popT <= 0) { this.popT = v.limiter ? 0.12 : 0.25; this.engineSound.pop(); }
    this.exhaustFlame = ex >= 2 && v.limiter;
    if (v.crash > 6) this.audio.play('crash');
    if (before > 0 && v.hp <= 0) this.toast(t('toast.carBroken'), 'bad');
    ctrl.pos.set(v.x, 0.12, v.z);
    ctrl.ry = v.ry;
    ctrl.anim = ANIM.sit;
    this.insidePlot = null;
    const look = this.input.look();
    const camBoxes = this.cityColliders(v.x, v.z, 10);
    v.updateCamera(dt, look, (o, d, max) => rayBoxes(o, d, max, camBoxes));
    ctrl.yaw = v.ry + Math.PI;
    const c = this.carMeshes.get(v.id);
    if (c) { c.x = v.x; c.z = v.z; c.ry = v.ry; c.v = v.v; c.hp = v.hp; c.tx = v.x; c.tz = v.z; c.tr = v.ry; c.placed = true; }
    this.me.root.visible = false;
    this.sendPosition(dt);
  }

  sendPosition(dt) {
    this.sendT -= dt;
    if (this.sendT > 0 || this.view !== this.myScene) return;
    this.sendT = SEND_INTERVAL;
    const p = this.ctrl.pos, r2 = (v) => Math.round(v * 100) / 100;
    const msg = { t: 'p', x: r2(p.x), y: r2(p.y), z: r2(p.z), ry: r2(this.ctrl.ry), a: this.ctrl.anim };
    if (this.vehicle.active) { const v = this.vehicle; msg.car = [r2(v.x), r2(v.z), r2(v.ry), r2(v.v), Math.round(v.hp)]; }
    const key = `${msg.x},${msg.y},${msg.z},${msg.ry},${msg.a},${msg.car ? msg.car[4] : ''}`;
    if (key === this.lastSent && this.idleSend > 0) { this.idleSend -= SEND_INTERVAL; return; }
    this.lastSent = key;
    this.idleSend = 1;
    this.send(msg);
  }

  updateEntities(dt) {
    const view = this.view, cam = this.engine.camera.position;
    const k = 1 - Math.exp(-12 * dt);
    const now = performance.now();
    for (const e of this.players.values()) {
      const show = e.present && e.scene === view && !e.inCar;
      e.ch.root.visible = show;
      if (!show) continue;
      e.x += (e.tx - e.x) * k; e.y += (e.ty - e.y) * k; e.z += (e.tz - e.z) * k;
      e.ry = angleLerp(e.ry, e.tr, k);
      e.ch.root.position.set(e.x, e.y, e.z);
      e.ch.root.rotation.y = e.ry;
      this.setOutline(e, Math.hypot(e.x - cam.x, e.z - cam.z) < OUTLINE_DIST);
      e.ch.update(dt, now < (e.swingUntil || 0) ? ANIM.swing : e.anim);
    }
    if (view === 'jail') this.jailView.update(dt);
    if (view === 'house') {
      this.showHouse();
      const me = this.mine, ct = me?.contract;
      this.houseView.setState({ vaultOpen: !!ct?.vaultOpen, looted: !!ct?.hacked, alarm: !!ct?.alarm && !!me?.wanted, cracking: me?.channel?.kind === 'crack' });
      this.houseView.update(dt, this.clock);
    }
    this.updateZaps(dt);
    if (view !== 'city') return;
    for (const n of this.npcs.values()) this.updateNpc(n, dt, k, cam);
    for (const o of this.cops.values()) this.updateCop(o, dt, k, cam);
    this.updateCars(dt, k);
    this.breakdowns.update(dt);
  }

  updateCop(o, dt, k, cam) {
    if (o.inCar) {
      // chasing by car: the officer rides in a patrol car with the lights on
      if (!o.car) { o.car = makeCar(null, { police: true }); this.cityView.root.add(o.car); }
      o.x += (o.tx - o.x) * k; o.z += (o.tz - o.z) * k; o.ry = angleLerp(o.ry, o.tr, k);
      o.car.visible = true;
      o.car.position.set(o.x, 0, o.z);
      o.car.rotation.y = o.ry;
      const on = Math.sin(performance.now() / 90) > 0;
      if (o.car.userData.lightR) { o.car.userData.lightR.material.emissiveIntensity = on ? 2.2 : 0.2; o.car.userData.lightB.material.emissiveIntensity = on ? 0.2 : 2.2; }
      o.ch.root.visible = false;
      return;
    }
    if (o.car) o.car.visible = false;
    this.updateNpc(o, dt, k, cam);
  }

  updateCars(dt, k) {
    for (const c of this.carMeshes.values()) {
      const mine = this.vehicle.active && this.vehicle.id === c.id;
      const prevRy = c.ry;
      if (!mine) { c.x += (c.tx - c.x) * k; c.z += (c.tz - c.z) * k; c.ry = angleLerp(c.ry, c.tr, k); }
      c.mesh.visible = c.placed;
      c.mesh.position.set(c.x, 0.02, c.z);
      c.mesh.rotation.y = c.ry;
      // front wheel angle: my own steering, or for other cars the angle that explains how fast they turn
      let steer;
      if (mine) steer = this.vehicle.steerVis * 0.45;
      else {
        const yawRate = dt > 0 ? angleDiff(prevRy, c.ry) / dt : 0;
        const v = c.v || 0;
        const want = Math.abs(v) > 1 ? Math.atan(2.76 * yawRate / v) : 0;
        c.steer = damp(c.steer || 0, Math.max(-0.45, Math.min(0.45, want)), 8, dt);
        steer = c.steer;
      }
      const spin = (c.v || 0) * dt / WHEEL_R;
      for (const w of c.mesh.userData.wheels || []) {
        w.rotation.x += spin;
        w.rotation.y = w.userData.front ? steer : 0;
      }
      // nitro flames from the exhausts
      if (mine || c.mesh.userData.flame) {
        let fl = c.mesh.userData.flame;
        if (!fl && mine) {
          fl = new THREE.Mesh(FLAME_GEO, new THREE.MeshBasicMaterial({ color: '#5ad1ff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
          fl.position.set(0, 0.33, -2.55);
          c.mesh.add(fl);
          c.mesh.userData.flame = fl;
        }
        fl.visible = mine && (this.vehicle.nitroOn || (this.exhaustFlame && Math.random() < 0.7));
        if (fl.visible) {
          fl.material.color.set(this.vehicle.nitroOn ? '#5ad1ff' : '#ff8a1f');
          fl.scale.set(1, 1, 0.8 + Math.random() * 0.6);
        }
      }
      // tyre smoke while drifting
      if (mine && Math.abs(this.vehicle.lat) > 3.2) {
        c.driftT = (c.driftT || 0) - dt;
        if (c.driftT <= 0) { c.driftT = 0.06; for (const sd of [-0.85, 0.85]) this.addSmoke(c.x - Math.sin(c.ry) * 1.4 + Math.cos(c.ry) * sd, c.z - Math.cos(c.ry) * 1.4 - Math.sin(c.ry) * sd); }
      }
      // a damaged car smokes
      if (c.hp < 35 && c.placed) {
        c.smokeT -= dt;
        if (c.smokeT <= 0) { c.smokeT = c.hp <= 0 ? 0.08 : 0.2; this.addSmoke(c.x + Math.sin(c.ry) * 1.9, c.z + Math.cos(c.ry) * 1.9); }
      }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.life -= dt;
      s.mesh.position.y += dt * 0.9;
      s.mesh.scale.multiplyScalar(1 + dt * 0.9);
      s.mesh.material.opacity = Math.max(0, s.life / 1.6) * 0.5;
      if (s.life <= 0) { s.mesh.removeFromParent(); s.mesh.material.dispose(); this.smokes.splice(i, 1); }
    }
  }

  addSmoke(x, z) {
    if (this.smokes.length > 60) return;
    const m = new THREE.Mesh(SMOKE_GEO, new THREE.MeshBasicMaterial({ color: '#5c5c66', transparent: true, opacity: 0.5, depthWrite: false }));
    m.position.set(x + (Math.random() - 0.5) * 0.4, 1.0, z + (Math.random() - 0.5) * 0.4);
    m.scale.setScalar(0.4 + Math.random() * 0.3);
    this.cityView.root.add(m);
    this.smokes.push({ mesh: m, life: 1.6 });
  }

  /** Taser: a jagged blue line from the officer to the target for a moment. */
  addZap(copId, pid) {
    const o = this.cops.get(copId);
    const target = pid === this.myId ? { x: this.ctrl.pos.x, y: this.ctrl.pos.y, z: this.ctrl.pos.z } : this.players.get(pid);
    if (!o || !target || !this.cityView) return;
    const pts = [];
    const ax = o.x, az = o.z, bx = target.x, bz = target.z;
    for (let i = 0; i <= 8; i++) {
      const k = i / 8, j = i === 0 || i === 8 ? 0 : 0.18;
      pts.push(new THREE.Vector3(ax + (bx - ax) * k + (Math.random() - 0.5) * j, 1.2 + (Math.random() - 0.5) * j, az + (bz - az) * k + (Math.random() - 0.5) * j));
    }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#7fd8ff', transparent: true, opacity: 1 }));
    this.cityView.root.add(line);
    this.zaps.push({ line, life: 0.4 });
    this.audio.play('zap');
  }

  updateZaps(dt) {
    for (let i = this.zaps.length - 1; i >= 0; i--) {
      const z = this.zaps[i];
      z.life -= dt;
      z.line.material.opacity = Math.max(0, z.life / 0.4);
      if (z.life <= 0) { z.line.removeFromParent(); z.line.geometry.dispose(); z.line.material.dispose(); this.zaps.splice(i, 1); }
    }
  }

  updateNpc(n, dt, k, cam) {
    n.x += (n.tx - n.x) * k;
    n.z += (n.tz - n.z) * k;
    n.ry = angleLerp(n.ry, n.tr, k);
    const d = Math.hypot(n.x - cam.x, n.z - cam.z);
    const vis = d < NPC_VIEW;
    n.ch.root.visible = vis;
    if (!vis) return;
    n.ch.root.position.set(n.x, groundY(n.x, n.z), n.z);
    n.ch.root.rotation.y = n.ry;
    this.setOutline(n, d < OUTLINE_DIST);
    n.ch.update(dt, n.anim);
  }

  setOutline(e, v) {
    if (e.outline === v) return;
    e.outline = v;
    e.ch.setOutlineVisible(v);
  }

  updateWorld(dt) {
    if (this.view === 'city' && this.cityView) {
      // the ride in is always in the morning (the clock still reads 20:00 from the evening before)
      const dark = this.engine.setClock(this.ride ? DAY_START_MIN : this.clock);
      const q = this.engine.quality;
      this.engine.setFog(q === 'low' ? 60 : 80, q === 'low' ? 300 : q === 'high' ? 850 : 650);
      const cine = this.ride || this.pickup;
      this.cityView.setDrop(cine ? null : jobTarget(this));
      this.cityView.update(dt, { dark, player: cine ? null : this.ctrl.pos, insidePlot: cine ? null : this.insidePlot, beacons: !this.pickup, focus: this.engine.focus });
      if (!cine) this.engine.follow(this.ctrl.pos.x, this.ctrl.pos.y, this.ctrl.pos.z);
    } else if (this.view === 'house') {
      this.engine.follow(this.ctrl.pos.x, 0, this.ctrl.pos.z);
    } else if (this.view === 'lobby') {
      this.lobby.update(dt, { depart: this.ride ? this.ride.depart : 0 });
      if (!this.ride) this.engine.follow(0, 0, 0);
    }
  }

  updateMusic() {
    let m = 'off';
    if (this.view === 'lobby') m = 'day';
    else if (this.view === 'city') m = this.phase === 'pickup' || this.clock >= 18.5 * 60 ? 'night' : 'day';
    if (this.cutscene.active || this.cutscene.choosing) m = 'off';
    if (m !== this.music) { this.music = m; this.audio.setMusic(m); }
  }

  updateTags() {
    const cam = this.engine.camera;
    const W = innerWidth, H = innerHeight;
    for (const e of this.players.values()) {
      // people already sitting in the lobby van don't need a label (the list shows who is in)
      let show = e.ch.root.visible && !(e.inVan && this.view === 'lobby');
      if (show) {
        tmpV.set(e.x, e.y + 2.45, e.z);
        if (tmpV.distanceTo(cam.position) > TAG_DIST) show = false;
        else {
          tmpV.project(cam);
          if (tmpV.z > 1) show = false;
          else {
            e.tag.style.left = `${((tmpV.x + 1) / 2) * W}px`;
            e.tag.style.top = `${((1 - tmpV.y) / 2) * H}px`;
          }
        }
      }
      if (show) {
        const text = `${e.icon}|${e.name}|${e.bot}|${e.wanted}`;
        if (text !== e.tagText) {
          e.tagText = text;
          e.tag.replaceChildren(...[e.icon ? icon(e.icon) : null, ` ${e.name} `, e.bot ? icon('bot') : null,
            ...Array.from({ length: e.wanted || 0 }, () => icon('wanted'))].filter(Boolean));
        }
      }
      if (show !== e.tagShown) { e.tagShown = show; e.tag.style.display = show ? '' : 'none'; }
    }
  }

  // ------------------------------------------------------------------ interactions (E / F)
  nearestPlayer(pos, maxD, filter) {
    let best = null, bd = maxD;
    for (const e of this.players.values()) {
      if (!e.present || e.scene !== this.view || e.inCar) continue;
      const d = Math.hypot(e.x - pos.x, e.z - pos.z);
      if (d < bd && filter(e)) { bd = d; best = e; }
    }
    return best;
  }

  updateInteractions() {
    const me = this.mine, st = this.state, pos = this.ctrl.pos;
    const inp = this.input;
    let eAct = null, fAct = null;
    const infos = [];
    this.nearOwnCounter = false;
    this.nearVan = false;
    const myB = this.myBiz();
    this.myRobbed = !!myB?.robbing;
    const free = !!(st && me) && !this.anyUiOpen() && !this.ride;

    const stunned = (me?.stun || 0) > 0 || !!me?.grabbedBy;
    if (free && !stunned && this.myScene === this.view && (this.view === 'lobby' || this.view === 'city')) {
      // a stunned player close by can be grabbed while E is held
      if (!me.grabbing && !me.inCar) {
        const victim = this.nearestPlayer(pos, STUN.grabRange, (e) => e.stunned && !e.grabbedBy && e.scene === this.view);
        if (victim) eAct = { text: t('prompt.grab', { n: victim.name }), icon: 'hand', grab: victim.id };
      } else if (me.grabbing) {
        const g = this.players.get(me.grabbing);
        infos.push({ icon: 'hand', text: t('prompt.grabbing', { n: g?.name || '' }) });
      }
    }
    if (free && !stunned && this.view === 'lobby' && !eAct) {
      const d = (x, z) => Math.hypot(pos.x - x, pos.z - z);
      if (d(BAT_RACK.x, BAT_RACK.z) < 2.8) eAct = { text: t(me.bat ? 'prompt.dropBat' : 'prompt.takeBat'), icon: 'bat', run: () => this.action('takeBat') };
      else if (d(LOBBY.wardrobe.x, LOBBY.wardrobe.z) < 3.4) eAct = { text: t('prompt.wardrobe'), icon: 'hanger', run: () => this.openSide('wardrobe') };
      else if (d(LOBBY.shop.x, LOBBY.shop.z) < 3.4) eAct = { text: t('prompt.shop'), icon: 'vending', run: () => this.openSide('shop') };
      if (me.bat && !me.grabbing) infos.push({ icon: 'bat', text: t('prompt.swing') });
    }
    // inside the house of a big job: the way out, the vault, the loot
    if (free && !stunned && this.view === 'house' && this.myScene === 'house' && me && st?.phase === 'day') {
      const ha = heistHouseActions(this, pos);
      if (ha.eAct && !eAct) eAct = ha.eAct;
      if (ha.fAct && !fAct) fAct = ha.fAct;
      infos.push(...ha.infos);
    }
    if (this.view === 'jail' && this.myScene === 'jail' && me) {
      const d = me.jailUntil || st?.day || 1;
      if (nearGate(pos.x, pos.z)) infos.push({ icon: 'lock', text: me.eliminated ? t('jail.gateForever') : t('jail.gate', { d }) });
      else infos.push({ icon: 'lock', text: me.eliminated ? t('jail.forever') : t('jail.until', { d }) });
      // benches, bunks, chairs: sit down / stand up
      if (free && !stunned && !eAct && this.jailT <= 0) {
        if (this.seat) eAct = { text: t('prompt.stand'), icon: 'chair', run: () => this.standUp() };
        else {
          let best = null, bd = 1.3;
          for (const s2 of this.jailSeats) {
            const dd = Math.hypot(pos.x - s2.x, pos.z - s2.z);
            if (dd < bd && !this.seatTaken(s2)) { bd = dd; best = s2; }
          }
          if (best) eAct = { text: t('prompt.sit'), icon: 'chair', run: () => this.sitDown(best) };
        }
      }
    }

    // the car: get in (E) when standing by it, get out (E) while driving
    if (free && !stunned && this.view === 'city' && st?.phase === 'day' && me && !me.eliminated && this.jailT <= 0) {
      if (this.vehicle.active) {
        eAct = { text: t('prompt.carOut'), icon: 'car', run: () => this.leaveCar() };
        const ca = carAction(this) || unlockAction(this, pos);
        if (ca?.info) infos.push({ icon: 'car', text: ca.info }); else if (ca) fAct = ca;
        if (this.vehicle.hp < 30) infos.push({ icon: 'wrench', text: this.vehicle.hp <= 0 ? t('prompt.carDead') : t('prompt.carDamaged') });
      } else if (!eAct && !me.grabbing) {
        const c = this.myCar();
        if (c && c.placed && Math.hypot(pos.x - c.x, pos.z - c.z) < 3.6) {
          if (c.hp <= 0) infos.push({ icon: 'wrench', text: t('prompt.carDead') });
          else eAct = { text: t('prompt.carIn'), icon: 'car', run: () => this.action('carIn', { id: c.id }) };
        }
      }
    }

    if (free && !stunned && !this.vehicle.active && this.view === 'city' && st.phase === 'day' && !me.jail && !me.eliminated && this.jailT <= 0) {
      const day = st.day;
      const surveil = !!myB && (myB.pausedUntil || 0) >= day;
      const myPlot = myB ? this.city.plots[myB.plot] : null;
      if (myPlot) {
        const T = BUSINESS_TYPES[myB.type];
        const inside = insideBusiness(myPlot, pos.x, pos.z, 0.3);
        const [rx, rz] = plotToWorld(myPlot, ...BIZ.register);
        this.nearOwnCounter = inside && Math.hypot(pos.x - rx, pos.z - rz) < 5.2;
        if (this.nearOwnCounter && T.kind === 'shop' && me.biz?.front) eAct = { text: t('prompt.answer'), run: () => this.openDialog() };
        if (this.nearOwnCounter && ((me.biz?.register || 0) > 0 || me.loot > 0)) {
          fAct = {
            text: me.biz?.register > 0 ? t('prompt.deposit', { v: formatMoney(me.biz.register) }) : t('prompt.bankLoot', { v: formatMoney(me.loot) }),
            run: () => this.action('deposit'),
          };
        }
        if (!eAct && myB.robbing && inside && this.nearestPlayer(pos, 4.4, (e) => insideBusiness(myPlot, e.x, e.z, 0.5))) {
          eAct = { text: t('prompt.stopThief'), run: () => this.action('stopThief') };
        }
        if (!eAct && me.contract && !me.contract.hacked && !me.hasPackage) {
          const [cx, cz] = plotToWorld(myPlot, ...BIZ.computer);
          if (Math.hypot(pos.x - cx, pos.z - cz) < 2.6) {
            if (surveil) infos.push(t('prompt.paused', { d: myB.pausedUntil }));
            else eAct = { text: t('prompt.hack'), hold: { kind: 'hack', target: 'base' } };
          }
        }
      }
      if (!eAct && me.hasPackage && me.contract) {
        const drop = this.city.drops.find((x) => x.id === me.contract.drop);
        if (drop && Math.hypot(pos.x - drop.x, pos.z - drop.z) < 4.6) eAct = { text: t('prompt.deliver'), run: () => this.action('deliver') };
      }
      // someone else's business: buy (F) or rob the register (hold E)
      for (const b of st.biz) {
        if (myB && b.id === myB.id) continue;
        const plot = this.city.plots[b.plot];
        if (!insideBusiness(plot, pos.x, pos.z, 0.2)) continue;
        const [qx, qz] = plotToWorld(plot, ...BIZ.queue[0]);
        const [rx, rz] = plotToWorld(plot, ...BIZ.register);
        if (!fAct && Math.hypot(pos.x - qx, pos.z - qz) < 4.2) {
          if (!b.ownerOnline || (b.pausedUntil || 0) >= day) infos.push({ icon: 'lock', text: t('prompt.shopClosed') });
          else if (!(me.boughtFrom || []).includes(b.id)) {
            fAct = { text: t('prompt.buy', { b: t(`biz.${b.type}`), p: formatMoney(b.price) }), run: () => this.action('buyFrom', { biz: b.id }) };
          }
        }
        if (!eAct && Math.hypot(pos.x - rx, pos.z - rz) < 2.6) {
          if (b.robbedToday) infos.push(t('prompt.robbedAlready'));
          else if (surveil) infos.push(t('prompt.paused', { d: myB.pausedUntil }));
          else if (!b.robbing) {
            eAct = { text: t('prompt.rob'), hold: { kind: 'rob', target: b.id } };
            if (b.guard) infos.push({ icon: 'guard', text: t('prompt.guarded') });
          }
        }
      }
      // the big job's house: pick the front door lock (Space at the right moment), or walk back in
      if (!eAct) {
        const hz = heistCityAction(this, pos);
        if (hz?.info) infos.push({ icon: 'lockpick', text: hz.info }); else if (hz) eAct = hz;
      }
      // jobs: orders, broken-down cars, buyers, taxi customers
      if (!eAct) {
        const ja = footAction(this, { pos, myB, nearCounter: this.nearOwnCounter });
        if (ja?.info) infos.push({ icon: 'taxi', text: ja.info }); else if (ja) eAct = ja;
      }
      // the mechanic can unlock your car's limiter
      if (!fAct) { const ua = unlockAction(this, pos); if (ua?.info) infos.push({ icon: 'wrench', text: ua.info }); else if (ua) fAct = ua; }
      // the till of your branch
      const br = branchRegister(this);
      if (!fAct && br && br.register > 0 && Math.hypot(pos.x - br.x, pos.z - br.z) < 5.2) {
        fAct = { text: t('prompt.deposit', { v: formatMoney(br.register) }), run: () => this.action('deposit') };
      }
      // pedestrians: pickpocket (hold E)
      if (!eAct) {
        let best = null, bd = 2.3;
        for (const n of this.npcs.values()) {
          if (n.flags & 29) continue; // at a counter, already robbed, running away or waiting for a job
          const d = Math.hypot(pos.x - n.x, pos.z - n.z);
          if (d < bd && !(myPlot && insideBusiness(myPlot, n.x, n.z))) { bd = d; best = n; }
        }
        if (best) {
          if (surveil) infos.push(t('prompt.paused', { d: myB.pausedUntil }));
          else eAct = { text: t('prompt.pickpocket'), hold: { kind: 'pick', target: best.id } };
        }
      }
    }

    if (eAct && !this.holding && inp.wasPressed('KeyE')) {
      if (eAct.grab) { this.grabHeld = eAct.grab; this.action('grab', { target: eAct.grab }); }
      else if (eAct.hold) { this.holding = eAct.hold; this.action('chStart', eAct.hold); }
      else eAct.run();
    }
    // the grab lasts as long as E is held
    if (this.grabHeld && (!inp.isDown('KeyE') || !free)) { this.grabHeld = null; this.action('grabStop'); }
    if (fAct && inp.wasPressed('KeyF')) fAct.run();
    if (this.holding && (!inp.isDown('KeyE') || !free || !this.holdValid(pos))) this.stopHold();

    const prompts = [];
    if (eAct) prompts.push({ key: 'E', text: eAct.text, icon: eAct.icon || null });
    if (fAct) prompts.push({ key: 'F', text: fAct.text, icon: fAct.icon || null });
    for (const s of infos) prompts.push(typeof s === 'string' ? { key: null, text: s } : { key: null, text: s.text, icon: s.icon });
    let progress = null;
    const ch = me?.channel;
    if (ch) {
      if (!this.chLocal || this.chLocal.t !== ch.t || this.chLocal.kind !== ch.kind) this.chLocal = { t: ch.t, kind: ch.kind, at: performance.now() };
      progress = clamp((ch.t + (performance.now() - this.chLocal.at) / 1000) / ch.total, 0, 1);
      if (ch.kind === 'hack' && !this.holding) prompts.unshift({ key: null, text: t('jobs.hacking'), icon: 'hacking' });
      if (ch.kind === 'crack') prompts.unshift({ key: null, text: t(ch.target === 'pc' ? 'heist.crackingPc' : 'heist.crackingPhone'), icon: ch.target === 'pc' ? 'gamingpc' : 'phone' });
    } else this.chLocal = null;
    if (this.view === 'lobby' || this.view === 'city' || this.view === 'jail' || this.view === 'house') this.hud.setPrompts(this.lockpick.open ? [] : prompts, progress);
    this.crackProgress = ch?.kind === 'crack' ? progress : null;
  }

  /** Out of the car on the driver's side (or the other side, or behind, if that is blocked). */
  leaveCar() {
    const v = this.vehicle;
    if (!v.active) return;
    const fx = Math.sin(v.ry), fz = Math.cos(v.ry);
    const spots = [[fz * 1.9, -fx * 1.9], [-fz * 1.9, fx * 1.9], [-fx * 3.4, -fz * 3.4], [fx * 3.4, fz * 3.4]];
    let x = v.x + spots[0][0], z = v.z + spots[0][1];
    for (const [ox, oz] of spots) {
      const px = v.x + ox, pz = v.z + oz;
      const blocked = this.cityColliders(px, pz, 1).some((c) => (c.h ?? 9) > 0.5 && !(c.y0 > 1.5) && px > c.x0 - 0.4 && px < c.x1 + 0.4 && pz > c.z0 - 0.4 && pz < c.z1 + 0.4);
      if (!blocked) { x = px; z = pz; break; }
    }
    const id = v.id;
    v.exit();
    this.ctrl.teleport(x, 0, z, v.ry);
    this.ctrl.yaw = v.ry + Math.PI;
    const c = this.carMeshes.get(id);
    if (c) { c.v = 0; }
    this.action('carOut', { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
    this.lastSent = '';
    this.audio.play('door');
  }

  /** Builds the inside of the house I'm in (only once per house). */
  showHouse() {
    const id = this.mine?.house ?? houseIdAt(this.ctrl.pos.x, this.ctrl.pos.z);
    if (id == null) return;
    this.houseView.show(id, this.mine?.contract?.kind || 'vault');
  }

  /** The house's walls and furniture where they are in the world (cached until the vault door moves). */
  houseColliders() {
    const id = this.houseId;
    if (id == null) return [];
    const open = !!this.mine?.contract?.vaultOpen;
    const key = `${id}|${open}`;
    if (key !== this.houseKey) {
      this.houseKey = key;
      const [ox, oz] = houseOrigin(id);
      const off = (b) => ({ ...b, x0: b.x0 + ox, x1: b.x1 + ox, z0: b.z0 + oz, z1: b.z1 + oz });
      this.houseCols = houseLayoutColliders(open).map(off);
      this.houseCamBoxes = houseCameraBoxes(open).map(off);
    }
    return this.houseCols;
  }

  updateHeistBanner() {
    const b = this.view === 'house' && !this.cutscene.active ? heistBanner(this) : null;
    const text = b ? b.text : '';
    if (text !== this.heistBannerText) {
      this.heistBannerText = text;
      this.heistBannerEl.replaceChildren(...(b ? [icon('alarmkit'), h('span', text)] : []));
      this.heistBannerEl.classList.toggle('hidden', !b);
    }
    this.heistBannerEl.classList.toggle('alert', !!b?.alert);
  }

  updateJailBanner() {
    const me = this.mine;
    const show = this.myScene === 'jail' && this.view === 'jail' && !!me && !this.cutscene.active && !this.cutscene.choosing;
    let text = !show ? '' : me.eliminated ? t('jail.bannerForever') : t('jail.banner', { d: me.jailUntil || this.state?.day || 1 });
    if (show && this.state?.fast && !me.eliminated) text += ` (${t('jail.fast')})`;
    if (text !== this.jailBannerText) {
      this.jailBannerText = text;
      this.jailBanner.textContent = text;
      this.jailBanner.classList.toggle('hidden', !show);
    }
  }

  holdValid(pos) {
    const hd = this.holding;
    const job = holdOk(this, hd, pos);
    if (job != null) return job;
    if (hd.kind === 'pick') {
      const n = this.npcs.get(hd.target);
      return !!n && Math.hypot(pos.x - n.x, pos.z - n.z) < 3.0;
    }
    if (hd.kind === 'rob') {
      const b = this.state?.biz.find((x) => x.id === hd.target);
      if (!b) return false;
      const [rx, rz] = plotToWorld(this.city.plots[b.plot], ...BIZ.register);
      return Math.hypot(pos.x - rx, pos.z - rz) < 3.3;
    }
    return true;
  }

  stopHold() {
    if (!this.holding) return;
    this.holding = null;
    this.action('chStop');
  }

  // ------------------------------------------------------------------ teardown
  destroy() {
    if (this.destroyed) return;
    this.resolveWaiters('failed');
    this.destroyed = true;
    this.phone.close();
    this.lobbyUI.closeSide();
    this.cutscene.stop();
    this.offLang?.();
    if (this.input.onLockChange) this.input.onLockChange = null;
    this.input.wantLock = false;
    this.input.unlock();
    this.chat.close?.();
    this.vehicle.exit();
    this.breakdowns.clear();
    this.engineSound.stop(true);
    for (const e of this.players.values()) e.ch.dispose();
    for (const n of this.npcs.values()) n.ch.dispose();
    for (const o of this.cops.values()) o.ch.dispose();
    for (const z of this.zaps) { z.line.geometry.dispose(); z.line.material.dispose(); }
    for (const sm of this.smokes) sm.mesh.material.dispose();
    this.zaps = []; this.smokes = []; this.carMeshes.clear();
    this.jailView.root.removeFromParent(); disposeTree(this.jailView.root);
    this.houseView.clear(); this.houseView.root.removeFromParent();
    this.players.clear(); this.npcs.clear(); this.cops.clear();
    this.me.dispose();
    if (this.cityView) { this.cityView.root.removeFromParent(); disposeTree(this.cityView.root); }
    if (this.cutscene.forest) { this.cutscene.forest.root.removeFromParent(); disposeTree(this.cutscene.forest.root); }
    this.ui.remove();
    this.lobby.root.visible = true;
    this.lobby.resetVan();
    this.audio.setMusic('off');
    try { this.link?.close(); } catch { /* ignore */ }
  }
}
