// Client side of the v0.3 jobs: where to go (beacon, maps, HUD), E/F prompts, and the broken-down cars on the road.
import * as THREE from 'three';
import { TAXI, UNLOCK } from '../config.js';
import { makeCar } from '../render/props.js';
import { plotToWorld, BIZ } from '../sim/citygen.js';
import { t } from '../i18n.js';
import { formatMoney } from '../util.js';

const near = (list, pos) => {
  let best = null, bd = Infinity;
  for (const it of list) { const d = Math.hypot(it.x - pos.x, it.z - pos.z); if (d < bd) { bd = d; best = it; } }
  return best;
};

const dropOf = (c, id) => c.city?.drops.find((d) => d.id === id) || null;

/** Where the player should go right now (the beacon), or null. */
export function jobTarget(c) {
  const me = c.mine;
  if (!me || !c.city || c.myScene !== 'city' || c.phase !== 'day') return null;
  const pos = c.ctrl.pos;
  if (me.contract?.big && !me.contract.hacked) { const s = dropOf(c, me.contract.site); if (s) return s; }
  if (me.hasPackage && me.contract) { const d = dropOf(c, me.contract.drop); if (d) return d; }
  if (me.order) { const o = (me.orders || []).find((x) => x.id === me.order); const d = o && dropOf(c, o.drop); if (d) return d; }
  const aboard = (me.rides || []).find((r) => r.state === 'aboard');
  if (aboard) return { x: aboard.tx, z: aboard.tz };
  const wait = near((me.rides || []).filter((r) => r.state === 'wait'), pos);
  if (wait) return wait;
  if (me.breakdown) return me.breakdown;
  return near(me.deals || [], pos);
}

/** Extra markers for the minimap and the big map. */
export function jobMarkers(c) {
  const me = c.mine, out = [];
  if (!me || !c.city) return out;
  if (me.contract?.big) {
    const s = dropOf(c, me.contract.hacked ? me.contract.drop : me.contract.site);
    if (s) out.push({ x: s.x, z: s.z, icon: me.contract.hacked ? 'package' : 'loot', color: '#ef476f', r: 14 });
  }
  if (me.order) {
    const o = (me.orders || []).find((x) => x.id === me.order);
    const d = o && dropOf(c, o.drop);
    if (d) out.push({ x: d.x, z: d.z, icon: 'courier', color: '#39ff6a', r: 13 });
  }
  for (const r of me.rides || []) {
    out.push(r.state === 'aboard' ? { x: r.tx, z: r.tz, icon: 'taxi', color: '#ffcc00', r: 13 } : { x: r.x, z: r.z, icon: 'passenger', color: '#ffcc00', r: 11 });
  }
  if (me.breakdown) out.push({ x: me.breakdown.x, z: me.breakdown.z, icon: 'wrench', color: '#ff9f1c', r: 12 });
  for (const d of me.deals || []) out.push({ x: d.x, z: d.z, icon: 'dealer', color: '#c77dff', r: 11 });
  return out;
}

/** HUD chip [icon, text] for the current job, or null. */
export function jobChip(c) {
  const me = c.mine;
  if (!me || c.phase !== 'day') return null;
  if (me.order) return ['courier', t('prompt.deliverOrder')];
  const ab = (me.rides || []).find((r) => r.state === 'aboard');
  if (ab) return ['passenger', t('hud.passenger', { n: ab.name })];
  const waiting = (me.orders || []).filter((o) => o.state === 'wait').length;
  if (waiting) return ['courier', `${t('orders.waiting')} (${waiting})`];
  if ((me.rides || []).length) return ['taxi', `${t('orders.taxiTitle')}: ${me.rides.length}`];
  if (me.breakdown) return ['wrench', t('orders.breakdown', { v: formatMoney(me.breakdown.reward) })];
  if ((me.deals || []).length) return ['dealer', `${t('orders.dealTitle')}: ${me.deals.length}`];
  return null;
}

/** The mechanic's limiter unlock: at the city garage or at another player's mechanic shop. */
export function unlockAction(c, pos) {
  const me = c.mine, st = c.state;
  if (!me?.carOwned || !c.city || c.phase !== 'day') return null;
  const near = (x, z) => Math.hypot(pos.x - x, pos.z - z) <= UNLOCK.range - 1;
  let at = near(c.city.garage.x, c.city.garage.z);
  for (const b of st?.biz || []) {
    if (at) break;
    if (b.type !== 'mechanic' || b.ownerId === c.myId) continue;
    const [x, z] = plotToWorld(c.city.plots[b.plot], ...BIZ.lotFront);
    at = near(x, z);
  }
  if (!at) return null;
  if (me.carUnlocked) return { info: t('unlock.done') };
  const kmh = me.carModel === 'hyper' ? UNLOCK.hyperKmh : UNLOCK.kmh;
  return { text: t('unlock.prompt', { v: kmh, c: formatMoney(UNLOCK.cost) }), icon: 'wrench', run: () => c.action('unlockCar') };
}

/** F while driving: taxi pick up / drop off, deliveries from the car. */
export function carAction(c) {
  const me = c.mine, v = c.vehicle;
  if (!me || !v.active) return null;
  const slow = Math.abs(v.v) < 2.5;
  const at = (x, z, r) => Math.hypot(v.x - x, v.z - z) < r;
  if (me.hasPackage && me.contract) {
    const d = dropOf(c, me.contract.drop);
    if (d && at(d.x, d.z, 6)) return { text: t('prompt.deliver'), icon: 'package', run: () => c.action('deliver') };
  }
  if (me.order) {
    const o = (me.orders || []).find((x) => x.id === me.order);
    const d = o && dropOf(c, o.drop);
    if (d && at(d.x, d.z, 7)) return { text: t('prompt.deliverOrder'), icon: 'courier', run: () => c.action('deliverOrder') };
  }
  const aboard = (me.rides || []).find((r) => r.state === 'aboard');
  if (aboard && at(aboard.tx, aboard.tz, TAXI.dropRange)) {
    return slow ? { text: t('prompt.taxiDrop', { n: aboard.name }), icon: 'passenger', run: () => c.action('taxiDrop') } : { info: t('prompt.stopCar') };
  }
  if (!aboard) {
    for (const r of me.rides || []) {
      if (r.state !== 'wait' || !at(r.x, r.z, TAXI.pickRange)) continue;
      return slow ? { text: t('prompt.taxiPick', { n: r.name }), icon: 'passenger', run: () => c.action('taxiPick', { ride: r.id }) } : { info: t('prompt.stopCar') };
    }
  }
  return null;
}

/** E on foot (or null): take/deliver orders, fix cars, deal. ctx = { pos, myB, nearCounter } */
export function footAction(c, { pos, myB, nearCounter }) {
  const me = c.mine;
  if (!me) return null;
  const d2 = (x, z) => Math.hypot(pos.x - x, pos.z - z);
  if (me.contract?.big && !me.contract.hacked) {
    const s = dropOf(c, me.contract.site);
    if (s && d2(s.x, s.z) < 3.6) return { text: t('prompt.heist'), icon: 'loot', hold: { kind: 'heist', target: me.contract.id } };
  }
  if (nearCounter && !me.biz?.front && !me.order && (me.orders || []).some((o) => o.state === 'wait')) {
    return { text: t('prompt.takeOrder'), icon: 'courier', run: () => c.action('takeOrder') };
  }
  if (me.order) {
    const o = (me.orders || []).find((x) => x.id === me.order);
    const d = o && dropOf(c, o.drop);
    if (d && d2(d.x, d.z) < 6) return { text: t('prompt.deliverOrder'), icon: 'courier', run: () => c.action('deliverOrder') };
  }
  if (me.breakdown && d2(me.breakdown.x, me.breakdown.z) < 3.6) return { text: t('prompt.fixCar'), icon: 'wrench', hold: { kind: 'fix', target: me.breakdown.id } };
  if (myB?.type === 'mechanic') {
    const car = c.myCar();
    if (car && car.placed && car.hp < 100 && d2(car.x, car.z) < 3.4) return { text: t('prompt.fixOwnCar'), icon: 'wrench', hold: { kind: 'fixOwn', target: car.id } };
  }
  for (const d of me.deals || []) {
    const n = c.npcs.get(d.id);
    if (n && d2(n.x, n.z) < 2.4) return { text: t('prompt.deal'), icon: 'dealer', hold: { kind: 'deal', target: d.id } };
  }
  for (const r of me.rides || []) if (r.state === 'wait' && d2(r.x, r.z) < 4) return { info: t('prompt.needTaxi') };
  return null;
}

/** Keeps a hold (E) going only while you stay close enough. */
export function holdOk(c, hd, pos) {
  const me = c.mine;
  if (hd.kind === 'fix') return !!me?.breakdown && Math.hypot(pos.x - me.breakdown.x, pos.z - me.breakdown.z) < 4.4;
  if (hd.kind === 'fixOwn') { const car = c.myCar(); return !!car && Math.hypot(pos.x - car.x, pos.z - car.z) < 4.4; }
  if (hd.kind === 'heist') { const s = me?.contract && dropOf(c, me.contract.site); return !!s && Math.hypot(pos.x - s.x, pos.z - s.z) < 4.4; }
  if (hd.kind === 'deal') { const n = c.npcs.get(hd.target); return !!n && Math.hypot(pos.x - n.x, pos.z - n.z) < 3.2; }
  return null;
}

/** Broken-down cars on the road (everyone sees them): hazard lights, smoke, and they block the way. */
export class BreakdownView {
  constructor(client) { this.c = client; this.items = new Map(); this.t = 0; }

  sync(list = []) {
    const root = this.c.cityView?.root;
    if (!root) return;
    const ids = new Set(list.map((k) => k.id));
    for (const [id, it] of this.items) if (!ids.has(id)) { it.mesh.removeFromParent(); this.items.delete(id); }
    for (const k of list) {
      if (this.items.has(k.id)) continue;
      const mesh = makeCar(k.color, { iridescent: false });
      mesh.position.set(k.x, 0.02, k.z);
      mesh.rotation.y = k.ry;
      const lamp = new THREE.MeshBasicMaterial({ color: '#ffae00', toneMapped: false });
      for (const [sx, sz] of [[-0.85, 2.05], [0.85, 2.05], [-0.85, -2.05], [0.85, -2.05]]) {
        const l = new THREE.Mesh(LAMP_GEO, lamp);
        l.position.set(sx, 0.75, sz);
        mesh.add(l);
      }
      // the bonnet is up
      const hood = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.1), new THREE.MeshStandardMaterial({ color: k.color, roughness: 0.3 }));
      hood.position.set(0, 1.35, 1.45); hood.rotation.x = -1.0;
      mesh.add(hood);
      root.add(mesh);
      this.items.set(k.id, { ...k, mesh, lamp, smokeT: 0 });
    }
  }

  update(dt) {
    this.t += dt;
    const on = Math.sin(this.t * 7) > 0;
    for (const it of this.items.values()) {
      it.lamp.color.set(on ? '#ffae00' : '#3a2600');
      it.smokeT -= dt;
      if (it.smokeT <= 0) { it.smokeT = 0.35; this.c.addSmoke(it.x + Math.sin(it.ry) * 1.9, it.z + Math.cos(it.ry) * 1.9); }
    }
  }

  colliders(x, z, r, out) {
    for (const it of this.items.values()) {
      if (Math.abs(it.x - x) > r + 3 || Math.abs(it.z - z) > r + 3) continue;
      const fx = Math.sin(it.ry), fz = Math.cos(it.ry);
      for (const off of [-1.35, 0, 1.35]) {
        const bx = it.x + fx * off, bz = it.z + fz * off;
        out.push({ x0: bx - 0.8, z0: bz - 0.8, x1: bx + 0.8, z1: bz + 0.8, h: 1.5 });
      }
    }
  }

  clear() { for (const it of this.items.values()) it.mesh.removeFromParent(); this.items.clear(); }
}

const LAMP_GEO = new THREE.SphereGeometry(0.09, 8, 6);

/** The till of the player's branch (for the deposit prompt). */
export function branchRegister(c) {
  const br = c.mine?.branch;
  if (!br || !c.city) return null;
  const [x, z] = plotToWorld(c.city.plots[br.plot], ...BIZ.register);
  return { x, z, register: br.register };
}
