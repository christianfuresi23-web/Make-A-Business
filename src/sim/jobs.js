// v0.3 jobs on the host: home deliveries (and the courier), taxi rides, broken-down cars for mechanics,
// street buyers for dealers, branches bought with a contract and the second floor.
// Mixed into GameServer (see the bottom of server.js); `this` is the server.
import { BUSINESS_TYPES, DELIVERY, TAXI, MECH, DEAL, BRANCH, FLOOR2, CAR, TAX, XP, DAY_START_MIN, DAY_END_MIN, BIG_JOB } from '../config.js';
import * as E from './economy.js';
import { plotToWorld, BIZ, nearestNode } from './citygen.js';
import { dist, clamp } from '../util.js';

const ORDER_SHOPS = (type) => BUSINESS_TYPES[type].kind === 'shop' && type !== 'mechanic';

export const JobsMixin = {
  tickJobs(dt) {
    this.syncBranches();
    this.updateDeliveries(dt);
    this.updateTaxi(dt);
    this.updateBreakdowns(dt);
    this.updateDeals(dt);
    this.updateInspections();
  },

  /** Tax checks: on some days an inspector comes; more than 10 sales without a receipt = a fine. */
  updateInspections() {
    for (const b of this.biz.values()) {
      if (b.branchOf || b.inspectAt == null || this.clock < b.inspectAt) continue;
      b.inspectAt = null;
      const owner = this.players.get(b.ownerId);
      if (!owner || owner.bot || !E.isOpen(b, this.day)) continue;
      if ((b.unprinted || 0) > TAX.maxUnprinted) {
        const paid = Math.min(TAX.fine, Math.max(0, owner.money));
        owner.money -= paid;
        owner.debt = (owner.debt || 0) + (TAX.fine - paid);
        owner.today.fines = (owner.today.fines || 0) + TAX.fine;
        this.toast(owner, 'toast.taxFine', { n: b.unprinted, v: TAX.fine }, 'bad');
        this.sfx(owner, 'siren');
      } else this.toast(owner, 'toast.taxOk', {}, 'good');
      owner.meDirty = true;
    }
  },

  /** Clears everything that only lives during a day. */
  resetJobs() {
    for (const b of this.biz.values()) {
      b.orders = []; b.orderN = 0; b.orderT = null; b.courierBusy = null;
      b.rides = []; b.callT = null;
      b.breakdown = null; b.bdT = null;
      b.unprinted = 0;
      b.inspectAt = !b.branchOf && this.rng.chance(TAX.inspectChance) ? DAY_START_MIN + this.rng.float(0.25, 0.95) * (DAY_END_MIN - DAY_START_MIN) : null;
    }
    for (const p of this.players.values()) {
      p.order = null; p.deals = []; p.dealT = null;
      p.bigOffer = !p.bot && !p.eliminated && this.bizOf(p) ? this.makeBigJob(p) : null;
      p.dealerAlertT = this.bizOf(p)?.type === 'dealer' && !p.bot ? DEAL.startDelay : 0;
    }
  },

  /** One big job a day: a house with a vault (pick the door lock, crack the vault), then the loot goes to a buyer. */
  makeBigJob(p = null) {
    const house = this.rng.pick(this.city.houses);
    // the buyer waits somewhere else in town, not round the corner
    const drops = this.city.drops;
    let drop = this.rng.pick(drops);
    for (let i = 0; i < 12 && dist(drop.x, drop.z, house.x, house.z) < 120; i++) drop = this.rng.pick(drops);
    return {
      id: this.newId('G'), big: true, kind: this.rng.pick(BIG_JOB.kinds), house: house.id, drop: drop.id,
      reward: Math.round((this.rng.int(...BIG_JOB.reward) * (p ? this.jobMult(p) : 1)) / 100) * 100, days: 3,
    };
  },

  /** A random sidewalk node between minD and maxD metres from (x, z). */
  randomNodeAt(x, z, minD, maxD) {
    const nodes = this.city.nodes;
    let any = 0;
    for (let i = 0; i < 80; i++) {
      const k = this.rng.int(0, nodes.length - 1);
      const d = dist(x, z, nodes[k][0], nodes[k][1]);
      if (d >= minD && d <= maxD) return k;
      any = k;
    }
    return any;
  },

  /** A spot along a kerb (the car on the road, its driver on the sidewalk) between minD and maxD from (x, z). */
  roadsideSpot(x, z, minD, maxD) {
    const blocks = this.city.blocks;
    for (let i = 0; i < 60; i++) {
      const blk = this.rng.pick(blocks);
      const edge = this.rng.pick(['n', 's', 'w', 'e']);
      const along = this.rng.float(0.2, 0.8);
      let cx, cz, ry, px, pz;
      if (edge === 'n' || edge === 's') {
        cx = blk.x0 + (blk.x1 - blk.x0) * along;
        cz = edge === 'n' ? blk.z0 - 1.05 : blk.z1 + 1.05;
        pz = edge === 'n' ? blk.z0 + 1.4 : blk.z1 - 1.4; px = cx + 1.2;
        ry = this.rng.chance(0.5) ? Math.PI / 2 : -Math.PI / 2;
      } else {
        cz = blk.z0 + (blk.z1 - blk.z0) * along;
        cx = edge === 'w' ? blk.x0 - 1.05 : blk.x1 + 1.05;
        px = edge === 'w' ? blk.x0 + 1.4 : blk.x1 - 1.4; pz = cz + 1.2;
        ry = this.rng.chance(0.5) ? 0 : Math.PI;
      }
      if (Math.abs(cx) > this.city.half - 3 || Math.abs(cz) > this.city.half - 3) continue;
      const d = dist(x, z, cx, cz);
      if (d < minD || d > maxD) continue;
      return { x: cx, z: cz, ry, px, pz };
    }
    return null;
  },

  // ------------------------------------------------------------------ home deliveries
  updateDeliveries(dt) {
    for (const b of this.biz.values()) {
      if (b.branchOf || !ORDER_SHOPS(b.type)) continue;
      const owner = this.players.get(b.ownerId);
      if (!owner || owner.bot) continue;
      b.orders ||= [];
      // orders nobody brought: the customer cancels
      for (const o of [...b.orders]) {
        if (o.state === 'out' || this.time <= o.until) continue;
        b.orders = b.orders.filter((x) => x !== o);
        if (owner.order === o.id) owner.order = null;
        this.addReview(b, this.rng.chance(0.6) ? 1 : 2, 'r.lateDelivery');
        this.toast(owner, 'toast.orderLate', {}, 'bad');
        owner.meDirty = true; this.stateDirty = true;
      }
      // the courier takes the orders waiting at the till, one at a time
      if (b.courier) {
        for (const o of b.orders) {
          if (o.state === 'wait' && !b.courierBusy && this.time - o.at > DELIVERY.courierDelay) {
            const drop = this.city.drops.find((d) => d.id === o.drop);
            const plot = this.plotOf(b);
            o.state = 'out';
            o.back = this.time + (drop ? dist(plot.x, plot.z, drop.x, drop.z) / DELIVERY.courierSpeed : 30) + 6;
            b.courierBusy = o.id;
            this.toast(owner, 'toast.courierOut', {}, 'info');
            owner.meDirty = true; this.stateDirty = true;
          }
          if (o.state === 'out' && this.time >= o.back) {
            const v = this.sale(b, Math.round(o.value * DELIVERY.courierCut), XP.job);
            b.register += v;
            this.addReview(b, this.rng.chance(0.7) ? 5 : 4, 'r.delivery');
            b.orders = b.orders.filter((x) => x !== o);
            b.courierBusy = null;
            this.toast(owner, 'toast.courierDone', { v }, 'good');
            this.sfx(owner, 'cash');
            owner.meDirty = true; this.stateDirty = true;
            break;
          }
        }
      }
      if (!E.isOpen(b, this.day)) continue;
      if (b.orderT == null) b.orderT = this.rng.float(20, 45);
      b.orderT -= dt;
      if (b.orderT > 0) continue;
      b.orderT = this.rng.float(...DELIVERY.every);
      if (b.orders.length >= DELIVERY.max) continue;
      const drop = this.rng.pick(this.city.drops);
      b.orderN = (b.orderN || 0) + 1;
      b.orders.push({
        id: this.newId('O'), n: b.orderN, drop: drop.id, value: Math.round(E.unitPrice(b) * DELIVERY.mult + DELIVERY.fee),
        at: this.time, until: this.time + DELIVERY.time, state: 'wait',
      });
      this.toast(owner, 'toast.newOrder', {}, 'info');
      this.sfx(owner, 'bell');
      owner.meDirty = true;
    }
  },

  actTakeOrder(p) {
    const b = this.bizOf(p);
    if (!b || this.phase !== 'day' || p.order) return;
    const [rx, rz] = plotToWorld(this.plotOf(b), ...BIZ.register);
    if (dist(p.x, p.z, rx, rz) > 6.5) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    const o = (b.orders || []).find((x) => x.state === 'wait');
    if (!o) return;
    o.state = 'carry';
    p.order = o.id;
    this.toast(p, 'toast.orderTaken', {}, 'good');
    this.sfx(p, 'click');
    p.meDirty = true; this.stateDirty = true;
  },

  actDeliverOrder(p) {
    const b = this.bizOf(p);
    const o = b && (b.orders || []).find((x) => x.id === p.order);
    if (!o) { p.order = null; return; }
    const drop = this.city.drops.find((d) => d.id === o.drop);
    if (!drop || dist(p.x, p.z, drop.x, drop.z) > 7) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    const v = this.sale(b, o.value, XP.job);
    p.money += v;
    p.today.served++;
    this.addReview(b, this.time - o.at < DELIVERY.time * 0.6 ? 5 : 4, 'r.delivery');
    b.orders = b.orders.filter((x) => x !== o);
    p.order = null;
    this.toast(p, 'toast.orderDone', { v }, 'good');
    this.sfx(p, 'cash');
    p.meDirty = true; this.stateDirty = true;
  },

  // ------------------------------------------------------------------ taxi
  updateTaxi(dt) {
    for (const b of this.biz.values()) {
      if (b.type !== 'taxi' || b.branchOf) continue;
      const owner = this.players.get(b.ownerId);
      if (!owner || owner.bot) continue;
      b.rides ||= [];
      for (const r of [...b.rides]) {
        if (r.state !== 'wait' || this.time <= r.until) continue;
        b.rides = b.rides.filter((x) => x !== r);
        const n = this.npcs.get(r.npc);
        if (n) { n.job = null; this.npcToStreet(n); }
        this.addReview(b, 1, 'r.taxiLost');
        this.toast(owner, 'toast.taxiLost', {}, 'bad');
        owner.meDirty = true;
      }
      if (!E.isOpen(b, this.day)) continue;
      if (b.callT == null) b.callT = this.rng.float(8, 20);
      b.callT -= dt;
      if (b.callT > 0) continue;
      b.callT = this.rng.float(...TAXI.every);
      if (b.rides.length >= TAXI.max) continue;
      const plot = this.plotOf(b);
      const node = this.randomNodeAt(plot.x, plot.z, 60, 260);
      const n = this.addNpc('fare', node);
      n.state = 'wait'; n.path = null;
      this.newRide(b, n, owner, 'call');
    }
  },

  newRide(b, n, owner, via, at = null) {
    const x = at ? at[0] : n.x, z = at ? at[1] : n.z;
    const dest = this.randomNodeAt(x, z, TAXI.minTrip, TAXI.maxTrip);
    const [tx, tz] = this.city.nodes[dest];
    const r = {
      id: this.newId('R'), npc: n.id, name: n.name, x, z, tx, tz,
      fare: Math.round(TAXI.base + dist(x, z, tx, tz) * TAXI.perMeter), state: 'wait', until: this.time + TAXI.wait, via, tone: n.tone || 'neutral',
    };
    b.rides.push(r);
    n.job = 'fare';
    if (owner) {
      this.toast(owner, via === 'call' ? 'toast.taxiCall' : 'toast.taxiBooked', {}, 'info');
      this.sfx(owner, 'bell');
      owner.meDirty = true;
    }
    return r;
  },

  /** A customer at the taxi office books a ride and waits next to the taxi. */
  taxiBooking(b, n, tone) {
    const owner = this.players.get(b.ownerId);
    b.queue = b.queue.filter((id) => id !== n.id);
    this.reflowQueue(b);
    const plot = this.plotOf(b);
    const stand = plotToWorld(plot, CAR.parkLocal[0] - 2.4, CAR.parkLocal[1] + 1.6);
    n.state = 'toStand'; n.bizId = null; n.speed = 1.7; n.tone = tone;
    n.path = [[n.x, n.z], plotToWorld(plot, ...BIZ.doorIn), plotToWorld(plot, ...BIZ.doorOut), stand]; n.pi = 0;
    if (owner) owner.today.served++;
    b.rides ||= [];
    if (b.rides.length >= TAXI.max + 2) { this.npcToStreet(n); return; }
    this.newRide(b, n, owner && !owner.bot ? owner : null, 'office', stand);
    if (owner) owner.meDirty = true;
  },

  actTaxiPick(p, rideId) {
    const b = this.bizOf(p);
    if (b?.type !== 'taxi' || this.phase !== 'day') return;
    const car = p.inCar && this.cars.get(p.inCar);
    if (!car || car.kind !== 'taxi') { this.toast(p, 'prompt.needTaxi', {}, 'bad'); return; }
    if ((b.rides || []).some((x) => x.state === 'aboard')) return;
    const r = (b.rides || []).find((x) => x.id === rideId && x.state === 'wait');
    if (!r) return;
    const n = this.npcs.get(r.npc);
    const px = n ? n.x : r.x, pz = n ? n.z : r.z;
    if (dist(car.x, car.z, px, pz) > TAXI.pickRange + 2) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    if (Math.abs(car.v) > 2.5) { this.toast(p, 'prompt.stopCar', {}, 'bad'); return; }
    r.state = 'aboard'; r.t0 = this.time; r.fx = px; r.fz = pz;
    if (n) this.removeNpc(n);
    this.toast(p, 'toast.taxiAboard', { n: r.name }, 'good');
    this.sfx(p, 'door');
    p.meDirty = true; this.stateDirty = true;
  },

  actTaxiDrop(p) {
    const b = this.bizOf(p);
    const r = b && (b.rides || []).find((x) => x.state === 'aboard');
    const car = p.inCar && this.cars.get(p.inCar);
    if (!r || !car) return;
    if (dist(car.x, car.z, r.tx, r.tz) > TAXI.dropRange + 2) { this.toast(p, 'toast.tooFar', {}, 'bad'); return; }
    if (Math.abs(car.v) > 2.5) { this.toast(p, 'prompt.stopCar', {}, 'bad'); return; }
    const trip = dist(r.fx, r.fz, r.tx, r.tz);
    const fast = this.time - r.t0 < trip / 8 + 25;
    let fare = r.fare;
    if (fast) fare = Math.round(fare * 1.2);
    if (car.hp < 50) fare = Math.round(fare * 0.8);
    fare = this.sale(b, fare, XP.job);
    p.money += fare;
    const stars = clamp((fast ? 5 : 4) - (car.hp < 50 ? 1 : 0) - (r.tone === 'rude' ? 1 : 0), 1, 5);
    this.addReview(b, stars, stars >= 4 ? 'r.taxi' : `r.${stars}`);
    b.rides = b.rides.filter((x) => x !== r);
    // the passenger gets out on the sidewalk and walks off
    const node = nearestNode(this.city, r.tx, r.tz);
    const side = [car.x + Math.cos(car.ry) * 1.8, car.z - Math.sin(car.ry) * 1.8];
    const n = this.addNpc('ped', node, side);
    n.path = [side, ...this.wanderPath(node, this.rng.int(4, 8))]; n.pi = 0;
    this.toast(p, 'toast.taxiFare', { v: fare }, 'good');
    this.sfx(p, 'cash');
    p.meDirty = true; this.stateDirty = true;
  },

  // ------------------------------------------------------------------ mechanic
  updateBreakdowns(dt) {
    for (const b of this.biz.values()) {
      if (b.type !== 'mechanic' || b.branchOf) continue;
      const owner = this.players.get(b.ownerId);
      if (!owner || owner.bot) continue;
      if (b.breakdown && this.time > b.breakdown.until) {
        this.endBreakdown(b);
        this.toast(owner, 'toast.breakdownGone', {}, 'bad');
      }
      if (b.breakdown || !E.isOpen(b, this.day)) continue;
      if (b.bdT == null) b.bdT = this.rng.float(15, 35);
      b.bdT -= dt;
      if (b.bdT > 0) continue;
      b.bdT = this.rng.float(...MECH.every);
      const plot = this.plotOf(b);
      const spot = this.roadsideSpot(plot.x, plot.z, 70, 300);
      if (!spot) continue;
      const n = this.addNpc('stuck', nearestNode(this.city, spot.px, spot.pz), [spot.px, spot.pz]);
      n.state = 'wait'; n.path = null; n.job = 'stuck';
      n.ry = Math.atan2(spot.x - spot.px, spot.z - spot.pz);
      b.breakdown = {
        id: this.newId('K'), x: spot.x, z: spot.z, ry: spot.ry, color: this.rng.pick(CAR.colors),
        reward: this.rng.int(...MECH.reward), until: this.time + MECH.until, npc: n.id,
      };
      this.toast(owner, 'toast.breakdown', {}, 'info');
      this.sfx(owner, 'bell');
      owner.meDirty = true; this.stateDirty = true;
    }
  },

  endBreakdown(b) {
    const k = b.breakdown;
    if (!k) return;
    b.breakdown = null;
    const n = this.npcs.get(k.npc);
    if (n) { n.job = null; this.npcToStreet(n); }
    this.stateDirty = true;
    const owner = this.players.get(b.ownerId);
    if (owner) owner.meDirty = true;
  },

  completeFix(p) {
    p.channel = null;
    const b = this.bizOf(p);
    const k = b?.breakdown;
    if (!k) return;
    const got = this.sale(b, k.reward, XP.job);
    p.money += got;
    p.today.served++;
    this.addReview(b, 5, 'r.fixed');
    this.endBreakdown(b);
    this.toast(p, 'toast.fixed', { v: got }, 'good');
    this.sfx(p, 'cash');
    p.meDirty = true;
  },

  completeFixOwn(p) {
    p.channel = null;
    const car = this.carOf(p);
    if (car) car.hp = 100;
    p.carHp = 100;
    this.toast(p, 'toast.carRepaired', {}, 'good');
    this.sfx(p, 'upgrade');
    this.stateDirty = true; p.meDirty = true;
  },

  // ------------------------------------------------------------------ dealer
  updateDeals(dt) {
    for (const p of this.players.values()) {
      if (p.bot || p.scene !== 'city' || p.eliminated) continue;
      if (this.bizOf(p)?.type !== 'dealer') continue;
      p.deals ||= [];
      if (p.dealerAlertT > 0) {
        p.dealerAlertT -= dt;
        if (p.dealerAlertT <= 0) {
          this.setWanted(p, DEAL.startStars, 'deal');
          this.toast(p, 'toast.dealerStart', {}, 'bad');
        }
      }
      for (const d of [...p.deals]) {
        const n = this.npcs.get(d.id);
        if (n && this.time <= d.until) continue;
        p.deals = p.deals.filter((x) => x !== d);
        if (n) { n.job = null; this.npcToStreet(n); }
        p.meDirty = true;
      }
      if (p.dealT == null) p.dealT = this.rng.float(5, 10);
      p.dealT -= dt;
      if (p.dealT > 0) continue;
      p.dealT = this.rng.float(...DEAL.every);
      if (p.deals.length >= DEAL.max) continue;
      const n = this.addNpc('buyer', this.randomNodeAt(p.x, p.z, 50, 220));
      n.state = 'wait'; n.path = null; n.job = 'buyer';
      p.deals.push({ id: n.id, reward: Math.round(this.rng.int(...DEAL.reward) * this.jobMult(p)), until: this.time + DEAL.until });
      this.toast(p, 'toast.newBuyer', {}, 'info');
      this.sfx(p, 'bell');
      p.meDirty = true;
    }
  },

  completeDeal(p, n) {
    p.channel = null;
    const d = (p.deals || []).find((x) => x.id === n.id);
    if (!d) return;
    p.deals = p.deals.filter((x) => x !== d);
    p.money += d.reward;
    p.today.crime += d.reward;
    const db = this.bizOf(p);
    if (db) this.addXp(db, XP.deal);
    if (p.wanted > 0) p.loot += d.reward;
    n.job = null;
    this.npcToStreet(n);
    this.toast(p, 'toast.dealDone', { v: d.reward }, 'good');
    this.sfx(p, 'cash');
    if (this.noticed(p, DEAL.notice)) this.setWanted(p, Math.max(2, p.wanted), 'deal');
    p.meDirty = true;
  },

  // ------------------------------------------------------------------ branch and second floor
  actBuyBranch(p, plotIndex) {
    const b = this.bizOf(p);
    if (!b || this.type(b).kind !== 'shop' || b.branchId || p.eliminated) return;
    const plot = this.city.plots[plotIndex];
    if (!plot) return;
    if ([...this.biz.values()].some((x) => x.plot === plotIndex)) { this.toast(p, 'toast.plotTaken', {}, 'bad'); return; }
    if (!this.spend(p, BRANCH.price)) return;
    const br = {
      id: this.newId('B'), type: b.type, ownerId: p.id, plot: plotIndex, level: 1, decor: [], priceMult: b.priceMult,
      cashier: true, guard: false, alarm: false, register: 0, reviews: b.reviews, pausedUntil: b.pausedUntil,
      robbedToday: false, boosts: b.boosts, heat: 0, ownerOnline: b.ownerOnline, queue: [], robbery: null,
      branchOf: b.id, floors: 1, orders: [], rides: [],
    };
    this.biz.set(br.id, br);
    b.branchId = br.id;
    this.toast(p, 'toast.branchBought', {}, 'good');
    this.sfx(p, 'upgrade');
    this.rateT = 0;
    this.stateDirty = true; p.meDirty = true;
  },

  actCloseBranch(p) {
    const b = this.bizOf(p);
    const br = b?.branchId && this.biz.get(b.branchId);
    if (!br) return;
    p.money += br.register;
    this.kickQueue(br);
    this.biz.delete(br.id);
    b.branchId = null;
    this.toast(p, 'toast.branchClosed', {}, 'info');
    this.rateT = 0;
    this.stateDirty = true; p.meDirty = true;
  },

  /** A branch shares reviews, prices and the open/closed state of its main shop. */
  syncBranches() {
    for (const br of [...this.biz.values()]) {
      if (!br.branchOf) continue;
      const main = this.biz.get(br.branchOf);
      if (!main) { this.kickQueue(br); this.biz.delete(br.id); this.stateDirty = true; continue; }
      br.ownerOnline = main.ownerOnline; br.pausedUntil = main.pausedUntil; br.priceMult = main.priceMult;
      br.reviews = main.reviews; br.boosts = main.boosts; br.type = main.type; br.ownerId = main.ownerId;
      br.xp = main.xp; br.luxury = main.luxury; br.receipts = main.receipts;
    }
  },

  /** Removes a business and its branch. */
  removeBusiness(b) {
    if (!b) return;
    const br = b.branchId && this.biz.get(b.branchId);
    if (br) { this.kickQueue(br); this.biz.delete(br.id); }
    this.kickQueue(b);
    this.biz.delete(b.id);
    this.stateDirty = true;
  },

  actFloor2(p, site = null) {
    const b = site || this.bizOf(p);
    if (!b || (b.floors || 1) >= 2 || BUSINESS_TYPES[b.type].kind === 'dealer') return;
    if (b.level < FLOOR2.minLevel) { this.toast(p, 'building.floor2.req', {}, 'bad'); return; }
    if (!this.spend(p, FLOOR2.cost)) return;
    b.floors = 2;
    this.afterUpgrade(p, b, 'toast.floorBuilt');
  },

  // ------------------------------------------------------------------ what clients see
  jobsMe(p, b) {
    const out = { order: p.order || null, deals: [], orders: [], rides: [], breakdown: null, branch: null, floors: b?.floors || 1, courier: !!b?.courier };
    if (b) {
      out.orders = (b.orders || []).map((o) => ({ id: o.id, n: o.n, drop: o.drop, value: o.value, state: o.state, left: Math.max(0, Math.round(o.until - this.time)) }));
      out.rides = (b.rides || []).map((r) => {
        const n = this.npcs.get(r.npc);
        return { id: r.id, name: r.name, x: n ? Math.round(n.x * 10) / 10 : r.x, z: n ? Math.round(n.z * 10) / 10 : r.z, tx: r.tx, tz: r.tz, fare: r.fare, state: r.state, left: Math.max(0, Math.round(r.until - this.time)) };
      });
      if (b.breakdown) { const k = b.breakdown; out.breakdown = { id: k.id, x: k.x, z: k.z, reward: k.reward, left: Math.max(0, Math.round(k.until - this.time)) }; }
      const br = b.branchId && this.biz.get(b.branchId);
      if (br) out.branch = { id: br.id, plot: br.plot, register: br.register, queue: br.queue.length };
    }
    for (const d of p.deals || []) {
      const n = this.npcs.get(d.id);
      if (n) out.deals.push({ id: d.id, x: Math.round(n.x * 10) / 10, z: Math.round(n.z * 10) / 10, reward: d.reward, left: Math.max(0, Math.round(d.until - this.time)) });
    }
    return out;
  },

  breakdownsPublic() {
    const out = [];
    for (const b of this.biz.values()) if (b.breakdown) out.push({ id: b.breakdown.id, x: b.breakdown.x, z: b.breakdown.z, ry: b.breakdown.ry, color: b.breakdown.color });
    return out;
  },
};
