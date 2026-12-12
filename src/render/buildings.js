// Business buildings. Each type has its own look, 5 levels and 8 visible upgrades.
// Built in plot-local space (origin = lot centre, +z = front towards the road) and merged per material.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, glow, textTexture, signTexture, wallSurface, SURF } from './materials.js';
import { makeCar } from './props.js';
import { compactGroup } from './batch.js';
import { Character } from './character.js';
import { BIZ, LOT, UPPER } from '../sim/citygen.js';
import { BUSINESS_TYPES } from '../config.js';

const G = {};
const geo = (k, make) => G[k] || (G[k] = make());
const box = (w, h, d) => geo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
const rbox = (w, h, d, r = 0.06) => geo(`rb${w}|${h}|${d}|${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r));
const cyl = (rt, rb, h, s = 12) => geo(`c${rt}|${rb}|${h}|${s}`, () => new THREE.CylinderGeometry(rt, rb, h, s));
const sph = (r, s = 12) => geo(`s${r}|${s}`, () => new THREE.SphereGeometry(r, s, Math.max(6, s - 4)));

export function mix(hex, other, t) {
  const a = new THREE.Color(hex), b = new THREE.Color(other);
  return `#${a.lerp(b, t).getHexString()}`;
}

class Builder {
  constructor() { this.group = new THREE.Group(); this.roof = new THREE.Group(); this.roof.name = 'roof'; this.dynamic = []; this.extras = []; }
  extra(obj) { this.extras.push(obj); return obj; }
  add(geometry, color, x, y, z, opts = {}) {
    const mat = typeof color === 'string' ? (opts.surf ? wallSurface(color, opts.surf) : toon(color, opts.mat || null)) : color;
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(x, y, z);
    if (opts.rot) m.rotation.set(...opts.rot);
    if (opts.scale) m.scale.set(...opts.scale);
    (opts.roof ? this.roof : this.group).add(m);
    if (opts.dynamic) this.dynamic.push(m);
    m.userData.dynamic = !!opts.dynamic;
    return m;
  }
}

function mergeGroup(src) { return compactGroup(src); }

const WALL_H = BIZ.wallH;
const BRASS = '#c4a046';

/**
 * @param {object} s { type, level, decor[], cashier, guard, alarm, signLines: [string,string] }
 * @returns {THREE.Group} with userData { roof, staff: Character[], alarmLight, beaconY }
 */
export function buildBusiness(s) {
  const type = s.type;
  const T = BUSINESS_TYPES[type];
  const lvl = s.level || 1;
  const has = (id) => (s.decor || []).includes(id);
  const b = new Builder();
  const accent = T.color;
  const special = {
    hacking: { wall: '#23233a', floor: '#1b1b29' },
    thief: { wall: '#6b4f3a', floor: '#5a4632' },
    farmer: { wall: '#8e3b35', floor: '#a47148' },
    lawyer: { wall: '#efe6d8', floor: '#7f5539' },
    cyber: { wall: '#e8f7fb', floor: '#cfd8dc' },
    scam: { wall: '#b0b7bf', floor: '#8d99ae' },
  }[type];
  // render walls tinted by the trade's colour, the way a painted shopfront looks, not a pastel cartoon
  let wall = lvl === 1 ? '#d8cfc4' : mix(accent, '#d9d0c0', 0.74);
  if (special) wall = special.wall;
  if (lvl >= 5) wall = mix(wall, '#fff6d6', 0.25);
  const trim = lvl >= 5 ? BRASS : mix(accent, '#2e2e2e', 0.4);
  const floorC = special?.floor || (lvl >= 3 ? '#e9e4dc' : '#c9b79c');
  const { x0, x1, z0, z1, doorHalf } = BIZ;
  const cz = (z0 + z1) / 2, depth = z1 - z0, width = x1 - x0;

  // ---- lot ground and floor
  const lotColor = { farmer: '#617d3e', carwash: '#8e959c', cardealer: '#a3a8af' }[type] || (lvl >= 3 ? '#aaa59c' : '#9c968c');
  b.add(box(LOT.w, 0.06, LOT.d), lotColor, 0, 0.13, 0, { surf: type === 'farmer' ? SURF.grass : lvl >= 3 ? SURF.paving : SURF.concrete });
  b.add(box(width, 0.08, depth), floorC, 0, 0.17, cz);
  // walkway to the door
  if (lvl >= 5 || s.luxury) b.add(box(3.2, 0.07, 5.8), '#a3121c', 0, 0.15, 6.0);
  else b.add(box(3.2, 0.07, 5.8), '#8f8a82', 0, 0.15, 6.0, { surf: SURF.paving });
  if (s.luxury) {
    // luxury: velvet ropes along the red carpet, gold band on the facade, planters with little trees
    for (const side of [-1, 1]) {
      for (const z of [4.0, 6.0, 8.0]) { b.add(cyl(0.06, 0.08, 1.0, 10), BRASS, side * 1.9, 0.65, z); b.add(sph(0.1, 10), BRASS, side * 1.9, 1.18, z); }
      b.add(box(0.06, 0.06, 4.0), '#9d0208', side * 1.9, 0.95, 6.0);
      b.add(box(0.9, 0.7, 0.9), '#111111', side * 3.4, 0.5, 4.4);
      b.add(sph(0.55, 10), '#2d6a4f', side * 3.4, 1.25, 4.4);
    }
    b.add(box(x1 - x0 + 0.5, 0.25, 0.5), BRASS, 0, WALL_H - 0.1, z1 + 0.05);
  }

  // ---- walls
  const t = 0.4;
  const PL = { surf: type === 'farmer' ? SURF.metal : SURF.plaster };
  b.add(box(width, WALL_H, t), wall, 0, WALL_H / 2, z0, PL);
  b.add(box(t, WALL_H, depth), wall, x0, WALL_H / 2, cz, PL);
  b.add(box(t, WALL_H, depth), wall, x1, WALL_H / 2, cz, PL);
  const segW = (x1 - x0) / 2 - doorHalf;
  const segX = doorHalf + segW / 2;
  const glassFront = lvl >= 3 && type !== 'thief' && type !== 'farmer';
  for (const side of [-1, 1]) {
    if (glassFront) {
      b.add(box(segW, 1.0, t), wall, segX * side, 0.5, z1, PL);
      b.add(box(segW, WALL_H - 3.1, t), wall, segX * side, 3.1 + (WALL_H - 3.1) / 2, z1, PL);
      b.add(box(segW - 0.1, 2.1, 0.08), toon('#8aa3b0', { transparent: true, opacity: 0.3, roughness: 0.05, metalness: 0.2 }), segX * side, 2.05, z1, { dynamic: true });
      b.add(box(0.15, 2.1, 0.5), trim, (doorHalf + 0.07) * side, 2.05, z1);
    } else {
      b.add(box(segW, WALL_H, t), wall, segX * side, WALL_H / 2, z1, PL);
      // small window
      if (type === 'thief') {
        for (let k = 0; k < 3; k++) b.add(box(2.0, 0.22, 0.08), '#8a6b4e', segX * side, 1.7 + k * 0.35, z1 + 0.25, { rot: [0, 0, (k - 1) * 0.15] });
      } else {
        b.add(box(2.4, 1.6, 0.08), '#e7e1d4', segX * side, 2.0, z1 + 0.19);
        b.add(box(2.2, 1.4, 0.1), toon('#34495a', { roughness: 0.06, metalness: 0.3 }), segX * side, 2.0, z1 + 0.22);
        b.add(box(2.4, 0.15, 0.2), trim, segX * side, 1.25, z1 + 0.22);
      }
    }
  }
  b.add(box(doorHalf * 2, WALL_H - 3.0, t), wall, 0, 3.0 + (WALL_H - 3.0) / 2, z1, PL);
  b.add(box(doorHalf * 2 + 0.3, 0.2, 0.55), trim, 0, 3.0, z1);
  if (lvl < 3 && type !== 'farmer') {
    // a low concrete plinth all round, where the rain splashes the walls
    b.add(box(width + 0.08, 0.35, t + 0.08), '#7f7b74', 0, 0.175, z0, { surf: SURF.concrete });
    for (const side of [-1, 1]) b.add(box(t + 0.08, 0.35, depth), '#7f7b74', side < 0 ? x0 : x1, 0.175, cz, { surf: SURF.concrete });
    for (const side of [-1, 1]) b.add(box(segW, 0.35, t + 0.08), '#7f7b74', segX * side, 0.175, z1, { surf: SURF.concrete });
  }
  if (lvl >= 3 && type !== 'thief') b.add(box(width + 0.1, 0.9, t + 0.06), '#8f897e', 0, 0.45, z0 + 0.0001, { surf: SURF.stone });
  if (lvl >= 3 && type !== 'thief') {
    // stone base band on side walls
    for (const side of [-1, 1]) b.add(box(t + 0.06, 0.9, depth), '#8f897e', (side < 0 ? x0 : x1), 0.45, cz, { surf: SURF.stone });
  }

  // ---- second floor: a room on the roof, outside stairs on the left
  const floors2 = (s.floors || 1) >= 2;
  const R0 = floors2 ? UPPER.y + UPPER.h : WALL_H; // where the roof sits
  if (floors2) buildUpper(b, { wall, trim, accent, width, depth, cz, x0, x1, z0, z1 });

  // ---- roof (hidden when you are inside)
  if (floors2 && type === 'farmer') b.add(box(width + 0.6, 0.35, depth + 0.6), mix(wall, '#000000', 0.35), 0, WALL_H + 0.17, cz);
  if (type === 'farmer') {
    const roofGeo = geo('barnRoof', () => {
      const shape = new THREE.Shape();
      shape.moveTo(-7.6, 0); shape.lineTo(0, 3.2); shape.lineTo(7.6, 0); shape.lineTo(-7.6, 0);
      return new THREE.ExtrudeGeometry(shape, { depth: 11.8, bevelEnabled: false });
    });
    b.add(roofGeo, '#7d2e3a', 0, R0, z0 - 0.4, { roof: true });
    b.add(box(1.2, 1.2, 0.1), '#ffffff', 0, R0 + 2.25, z1 + 0.42, { roof: true });
  } else {
    if (floors2) b.add(box(width + 0.6, 0.35, depth + 0.6), mix(wall, '#000000', 0.35), 0, WALL_H + 0.17, cz);
    b.add(box(width + 0.6, 0.35, depth + 0.6), lvl >= 5 ? BRASS : mix(wall, '#000000', 0.35), 0, R0 + 0.17, cz, { roof: true });
  }
  if (lvl >= 4 && type !== 'farmer' && !floors2) {
    const up = mix(wall, '#ffffff', 0.1);
    b.add(box(width - 1, 3.2, depth - 1.5), up, 0, WALL_H + 1.95, cz - 0.4, { roof: true });
    for (let k = -2; k <= 2; k++) b.add(box(1.6, 1.2, 0.08), glow('#ffe8a3', 0.35), k * 2.6, WALL_H + 2.3, z1 - 1.12, { roof: true });
    b.add(box(width - 0.6, 0.3, depth - 1.1), mix(up, '#000000', 0.3), 0, WALL_H + 3.7, cz - 0.4, { roof: true });
  }
  if (lvl >= 5) {
    // rooftop billboard with the business icon colour
    const yb = (floors2 ? R0 - 3.5 : WALL_H) + (type === 'farmer' ? 3.4 : 3.85);
    b.add(box(0.25, 3, 0.25), '#3d405b', -3, yb + 1.5, cz, { roof: true });
    b.add(box(0.25, 3, 0.25), '#3d405b', 3, yb + 1.5, cz, { roof: true });
    b.add(box(8, 2.6, 0.3), glow(accent, 0.6), 0, yb + 3.6, cz, { roof: true });
    b.add(box(8.4, 0.25, 0.4), BRASS, 0, yb + 2.2, cz, { roof: true });
  }
  if (has('ac')) {
    b.add(rbox(1.6, 1.0, 1.2), '#dee2e6', -4, R0 + 0.85, cz - 2, { roof: true });
    b.add(cyl(0.4, 0.4, 0.1, 12), '#495057', -4, R0 + 1.4, cz - 2, { roof: true });
    b.add(rbox(1.2, 0.8, 0.5), '#dee2e6', x1 + 0.5, 2.6, cz - 2);
  }

  // ---- sign: a big board on the front, above the roof line (never hidden by the roof or the awning)
  const SIGN_W = 9.2, SIGN_H = (SIGN_W * 256) / 1536;
  const sy = WALL_H + 0.62, sz = z1 + 0.4;
  // the board is painted in a darkened trade colour, not neon
  const tex = signTexture(s.signLines || ['SHOP'], {
    bg: s.luxury ? '#151515' : lvl === 1 ? '#7d5131' : mix(accent, '#34312e', 0.3), fg: s.luxury ? '#d8b25a' : lvl === 1 ? '#f6ead2' : null, iconName: T.icon, trim: s.luxury || lvl >= 5 ? BRASS : null,
  });
  b.add(rbox(SIGN_W + 0.36, SIGN_H + 0.3, 0.3, 0.08), lvl >= 5 ? BRASS : '#2a2a2a', 0, sy, sz);
  const signMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const sign = new THREE.Mesh(geo('signBoard', () => new THREE.PlaneGeometry(SIGN_W, SIGN_H)), signMat);
  sign.position.set(0, sy, sz + 0.16);
  sign.userData.dynamic = true;
  b.group.add(sign);
  if (has('neon')) {
    const n = glow('#ff4fd8', 1.4);
    const hx = SIGN_W / 2 + 0.32, hy = SIGN_H / 2 + 0.28;
    b.add(box(hx * 2 + 0.08, 0.08, 0.08), n, 0, sy + hy, sz + 0.22);
    b.add(box(hx * 2 + 0.08, 0.08, 0.08), n, 0, sy - hy, sz + 0.22);
    b.add(box(0.08, hy * 2, 0.08), n, -hx, sy, sz + 0.22);
    b.add(box(0.08, hy * 2, 0.08), n, hx, sy, sz + 0.22);
    b.add(rbox(1.3, 0.5, 0.06, 0.1), glow('#39ff6a', 1.3), -4.6, 2.3, z1 + 0.28);
  }
  // ---- ceiling, seen from inside (the roof stays on), with light panels
  const ceilGeo = geo('ceiling', () => { const g = new THREE.PlaneGeometry(width - 0.4, depth - 0.4); g.rotateX(Math.PI / 2); return g; });
  b.add(ceilGeo, special ? mix(special.wall, '#ffffff', 0.3) : '#f4efe7', 0, WALL_H - 0.04, cz);
  for (const [lx, lz] of [[-3.4, -5.4], [3.4, -5.4], [-3.4, -0.8], [3.4, -0.8]]) b.add(box(2.2, 0.06, 0.7), glow('#fff3cf', 1.1), lx, WALL_H - 0.08, lz);
  if (lvl >= 2 && type !== 'thief') {
    // striped awning
    for (let k = 0; k < 6; k++) {
      b.add(box(1.05, 0.06, 1.4), k % 2 ? '#ebe5d8' : mix(accent, '#2e2e2e', 0.25), -2.6 + k * 1.05, 3.45, z1 + 0.85, { rot: [0.35, 0, 0] });
    }
  }

  // ---- counter, register, computer
  const c = BIZ.counter;
  const counterC = { hacking: '#2b2b44', cyber: '#ffffff', lawyer: '#6f4518', thief: '#6b4f3a' }[type] || (lvl >= 3 ? mix(accent, '#ffffff', 0.25) : '#b08968');
  b.add(rbox(c.x1 - c.x0, c.h, c.z1 - c.z0, 0.06), counterC, (c.x0 + c.x1) / 2, c.h / 2 + 0.17, (c.z0 + c.z1) / 2);
  b.add(box(c.x1 - c.x0 + 0.2, 0.08, c.z1 - c.z0 + 0.2), lvl >= 5 ? BRASS : '#f1f3f5', (c.x0 + c.x1) / 2, c.h + 0.21, (c.z0 + c.z1) / 2);
  const [rx, rz] = BIZ.register;
  b.add(rbox(0.6, 0.35, 0.45), '#495057', rx, c.h + 0.42, rz);
  b.add(box(0.4, 0.2, 0.04), glow('#06d6a0', 0.6), rx, c.h + 0.7, rz + 0.12, { rot: [-0.4, 0, 0] });
  const [kx, kz] = BIZ.computer;
  b.add(box(0.8, 0.5, 0.06), '#212529', kx, c.h + 0.6, kz - 0.1);
  b.add(box(0.7, 0.4, 0.02), glow(type === 'hacking' ? '#39ff6a' : '#4cc9f0', 0.7), kx, c.h + 0.6, kz - 0.06);
  b.add(box(0.6, 0.04, 0.22), '#343a40', kx, c.h + 0.27, kz + 0.2);

  // ---- type-specific props
  typeProps(b, type, lvl, accent, has('equipment'));

  // ---- decor upgrades
  if (has('plants')) {
    for (const [px, pz] of [[-2.5, 3.9], [2.5, 3.9], [-6.2, -7.2], [6.2, -7.2]]) {
      b.add(cyl(0.32, 0.24, 0.5, 10), '#bc6c25', px, 0.42, pz);
      b.add(sph(0.45, 8), '#40916c', px, 1.0, pz);
      b.add(sph(0.3, 8), '#52b788', px + 0.15, 1.35, pz);
    }
  }
  if (has('speakers')) {
    for (const side of [-1, 1]) {
      b.add(rbox(0.5, 0.8, 0.4), '#212529', 6.3 * side, 3.3, -7.5);
      b.add(cyl(0.16, 0.16, 0.05, 10), '#6c757d', 6.3 * side, 3.4, -7.28, { rot: [Math.PI / 2, 0, 0] });
    }
  }
  if (has('tv')) {
    b.add(box(0.12, 1.5, 2.6), '#111', x0 + 0.3, 2.6, -2.5);
    b.add(box(0.04, 1.3, 2.4), glow('#4895ef', 0.8), x0 + 0.38, 2.6, -2.5);
  }
  if (has('waiting')) {
    b.add(rbox(2.6, 0.5, 0.9), mix(accent, '#000000', 0.2), -5.2, 0.45, 1.6);
    b.add(rbox(2.6, 0.7, 0.25), mix(accent, '#000000', 0.2), -5.2, 0.85, 2.1);
    b.add(cyl(0.45, 0.45, 0.06, 12), '#f8f9fa', -5.2, 0.6, 0.4);
    b.add(cyl(0.06, 0.06, 0.45, 6), '#adb5bd', -5.2, 0.37, 0.4);
  }
  if (has('parking')) {
    for (let k = 0; k < 3; k++) b.add(box(0.15, 0.02, 4.4), '#ffffff', 4.0 + k * 2.6, 0.17, 6.2);
    const car = makeCar('#ffb703');
    car.position.set(5.3, 0.15, 6.4);
    car.scale.setScalar(0.85);
    b.extra(car);
  }

  // ---- security
  let alarmLight = null;
  if (s.alarm) {
    b.add(rbox(0.6, 0.6, 0.25), '#f8f9fa', x1 - 1.2, 3.5, z1 + 0.3);
    const am = glow('#ff1f1f', 0.4).clone();
    am.userData.owned = true;
    alarmLight = b.add(sph(0.2, 10), am, x1 - 1.2, 3.5, z1 + 0.48, { dynamic: true });
  }

  const merged = mergeGroup(b.group);
  const roof = mergeGroup(b.roof);
  roof.name = 'roof';
  merged.add(roof);
  // prefabs (cars) stay separate
  for (const o of b.extras) merged.add(o);
  const staff = [];
  if (s.cashier && T.kind === 'shop') {
    const ch = new Character({ skin: '#e0ac69', hair: 'bun', hairColor: '#5a3825', hat: 'none', glasses: 'none', top: 'tshirt', topColor: accent, bottom: 'pants', bottomColor: '#3d405b', shoes: '#222222', acc: 'none' });
    ch.root.position.set(1.7, 0.17, -6.3);
    merged.add(ch.root);
    staff.push(ch);
  }
  if (s.courier && !s.courierOut && T.kind === 'shop') {
    const ch = new Character({ skin: '#c68642', hair: 'short', hairColor: '#2b1d14', hat: 'cap', glasses: 'none', top: 'jacket', topColor: '#ff7b00', bottom: 'pants', bottomColor: '#3d405b', shoes: '#222222', acc: 'none' });
    ch.root.position.set(-4.6, 0.17, -2.2);
    ch.root.rotation.y = 0.6;
    ch.setHeld('box');
    merged.add(ch.root);
    staff.push(ch);
  }
  if (s.guard) {
    const ch = new Character({ skin: '#8d5524', hair: 'none', hairColor: '#111', hat: 'cap', glasses: 'sun', top: 'jacket', topColor: '#111111', bottom: 'pants', bottomColor: '#111111', shoes: '#111111', acc: 'none' });
    ch.root.position.set(2.6, 0.15, 4.3);
    merged.add(ch.root);
    staff.push(ch);
  }
  if (alarmLight) {
    const l = merged.children.find((o) => o.material === alarmLight.material && o.geometry === alarmLight.geometry);
    merged.userData.alarmLight = l;
  }
  merged.userData.roof = roof;
  merged.userData.staff = staff;
  return merged;
}

/** The room upstairs, the outside stairs with railings and the landing (matches citygen upperColliders). */
function buildUpper(b, { wall, trim, accent, width, depth, cz, x0, x1, z0, z1 }) {
  const U = UPPER, Y = U.y, H = U.h, t = 0.4;
  const glass = toon('#8aa3b0', { transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2 });
  const up = mix(wall, '#ffffff', 0.12);
  // floor and ceiling
  b.add(box(width - 0.4, 0.06, depth - 0.4), '#b08968', 0, Y + 0.03, cz);
  const ceil = geo('upCeil', () => { const g = new THREE.PlaneGeometry(width - 0.4, depth - 0.4); g.rotateX(Math.PI / 2); return g; });
  b.add(ceil, '#f4efe7', 0, Y + H - 0.04, cz);
  for (const [lx, lz] of [[-3.4, -4.4], [3.4, -4.4], [-3.4, 0.4], [3.4, 0.4]]) b.add(box(2.0, 0.06, 0.6), glow('#fff3cf', 1.0), lx, Y + H - 0.08, lz);
  // walls: back and right solid with a window, front with a band of glass above the sign, left with the door
  const PL = { surf: SURF.plaster };
  b.add(box(width, H, t), up, 0, Y + H / 2, z0, PL);
  b.add(box(t, H, depth), up, x1, Y + H / 2, cz, PL);
  b.add(box(0.1, 1.3, 3.0), glass, x1 + 0.16, Y + 1.9, cz - 1);
  b.add(box(width, 1.45, t), up, 0, Y + 0.72, z1, PL);
  b.add(box(width, 0.5, t), up, 0, Y + H - 0.25, z1, PL);
  b.add(box(width - 0.2, H - 1.95, 0.08), glass, 0, Y + 1.45 + (H - 1.95) / 2, z1, { dynamic: true });
  for (let k = -2; k <= 2; k++) b.add(box(0.16, H - 1.95, 0.5), trim, k * 3.3, Y + 1.45 + (H - 1.95) / 2, z1);
  const segA = U.door[0] - z0, segB = z1 - U.door[1];
  b.add(box(t, H, segA), up, x0, Y + H / 2, z0 + segA / 2, PL);
  b.add(box(t, H, segB), up, x0, Y + H / 2, U.door[1] + segB / 2, PL);
  b.add(box(t, H - 2.4, U.door[1] - U.door[0]), up, x0, Y + 2.4 + (H - 2.4) / 2, (U.door[0] + U.door[1]) / 2, PL);
  b.add(box(0.5, 0.16, U.door[1] - U.door[0] + 0.3), trim, x0 - 0.05, Y + 2.45, (U.door[0] + U.door[1]) / 2);
  // furniture: desk with a monitor, sofa, shelf with books, rug, plants
  b.add(rbox(3.4, 0.12, 1.2), '#6f4518', 3.9, Y + 0.8, -6.8);
  for (const dx of [-1.5, 1.5]) b.add(box(0.1, 0.78, 1.0), '#3d2a14', 3.9 + dx, Y + 0.4, -6.8);
  b.add(box(0.9, 0.55, 0.06), '#212529', 3.9, Y + 1.25, -7.2);
  b.add(box(0.8, 0.45, 0.02), glow('#4cc9f0', 0.6), 3.9, Y + 1.25, -7.16);
  b.add(rbox(3.4, 0.45, 1.2, 0.12), mix(accent, '#000000', 0.25), -3.9, Y + 0.3, 1.0);
  b.add(rbox(3.4, 0.7, 0.3, 0.12), mix(accent, '#000000', 0.25), -3.9, Y + 0.65, 1.5);
  b.add(box(0.6, 2.2, 3.8), '#7f5539', 6.5, Y + 1.1, -1.7);
  ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec', '#f78c6b'].forEach((col, i) => {
    for (const sh of [0.6, 1.3]) b.add(box(0.35, 0.42, 0.28), col, 6.25, Y + sh + 0.21, -3.2 + i * 0.6 + (sh > 1 ? 0.15 : 0));
  });
  b.add(box(4.6, 0.02, 3.0), mix(accent, '#ffffff', 0.45), -1, Y + 0.07, -2.4);
  for (const [px, pz] of [[-6.2, -7.2], [6.2, 2.0]]) {
    b.add(cyl(0.32, 0.24, 0.5, 10), '#bc6c25', px, Y + 0.3, pz);
    b.add(sph(0.45, 8), '#40916c', px, Y + 0.9, pz);
  }
  // outside stairs (solid concrete steps) climbing from the front to the back
  const stepD = (U.stairFront - U.stairBack) / U.steps, sw = U.stairX1 - U.stairX0, sx = (U.stairX0 + U.stairX1) / 2;
  for (let i = 0; i < U.steps; i++) {
    const top = (Y * (i + 1)) / U.steps;
    b.add(box(sw, top, stepD), i % 2 ? '#b9b4ad' : '#c4bfb8', sx, top / 2, U.stairFront - (i + 0.5) * stepD);
  }
  // landing on two posts
  const lw = x0 + 0.2 - U.stairX0, ld = U.stairBack - U.landZ0;
  b.add(box(lw, 0.3, ld), '#b9b4ad', U.stairX0 + lw / 2, Y - 0.15, U.landZ0 + ld / 2);
  b.add(box(0.25, Y - 0.3, 0.25), '#8d99ae', U.stairX0 + 0.15, (Y - 0.3) / 2, U.landZ0 + 0.15);
  // railings
  const rail = '#2b2d42';
  const railLen = U.stairFront - stepD * 3 - U.landZ0;
  for (let k = 0; k <= 6; k++) {
    const z = U.landZ0 + (railLen * k) / 6;
    const floorY = z > U.stairBack ? (Y * Math.max(0, Math.min(U.steps, Math.ceil((U.stairFront - z) / stepD)))) / U.steps : Y;
    b.add(box(0.06, 1.0, 0.06), rail, U.stairX0 - 0.06, floorY + 0.5, z);
  }
  const pitch = Math.atan2(Y, U.stairFront - U.stairBack);
  const runLen = Math.hypot(U.stairFront - stepD * 3 - U.stairBack, (Y * (U.steps - 3)) / U.steps);
  b.add(box(0.08, 0.08, runLen), rail, U.stairX0 - 0.06, (Y * 3) / U.steps + (Y * (U.steps - 3)) / U.steps / 2 + 1.0, (U.stairFront - stepD * 3 + U.stairBack) / 2, { rot: [pitch, 0, 0] });
  b.add(box(0.08, 0.08, ld), rail, U.stairX0 - 0.06, Y + 1.0, U.landZ0 + ld / 2);
  b.add(box(lw, 0.08, 0.08), rail, U.stairX0 + lw / 2, Y + 1.0, U.landZ0 - 0.04);
  void cz;
}

function typeProps(b, type, lvl, accent, pro) {
  const extra = lvl >= 3 ? 1 : 0;
  switch (type) {
    case 'carwash': {
      // wash bay in the yard
      for (const side of [-1, 1]) b.add(box(0.35, 4, 0.35), accent, 4.8 + side * 2.6, 2, 6.0);
      b.add(box(5.6, 0.5, 0.6), accent, 4.8, 4.0, 6.0);
      for (const side of [-1, 1]) b.add(cyl(0.55, 0.55, 2.6, 12), toon('#4cc9f0'), 4.8 + side * 1.9, 1.6, 6.0);
      const car = makeCar('#e63946'); car.position.set(4.8, 0.15, 6.2); car.rotation.y = Math.PI / 2; car.scale.setScalar(0.8); b.extra(car);
      for (let k = 0; k < 3 + extra * 2; k++) b.add(cyl(0.12, 0.12, 0.4, 8), ['#06d6a0', '#ffd166', '#ef476f', '#118ab2'][k % 4], -6.3 + k * 0.4, 1.4, -7.3);
      b.add(box(3, 0.1, 0.5), '#adb5bd', -5.3, 1.15, -7.3);
      if (pro) b.add(rbox(1.2, 1.6, 1.0), '#00b4d8', -6.0, 0.95, -1.0);
      break;
    }
    case 'telephony':
    case 'computer': {
      const tables = lvl >= 3 ? [[-4.8, -0.5], [4.6, -0.5], [-4.8, 1.8], [4.6, 1.8]] : [[-4.8, -0.5], [4.6, -0.5]];
      for (const [tx, tz] of tables) {
        b.add(rbox(2.2, 0.9, 1.1), '#f8f9fa', tx, 0.62, tz);
        for (let k = -1; k <= 1; k++) {
          if (type === 'telephony') b.add(rbox(0.22, 0.04, 0.42, 0.02), '#212529', tx + k * 0.6, 1.1, tz);
          else {
            b.add(box(0.5, 0.36, 0.04), '#212529', tx + k * 0.65, 1.3, tz - 0.1);
            b.add(box(0.44, 0.3, 0.02), glow('#4cc9f0', 0.5), tx + k * 0.65, 1.3, tz - 0.07);
          }
        }
      }
      b.add(box(6, 2.2, 0.3), mix(accent, '#ffffff', 0.4), 0, 1.6, -7.6);
      if (type === 'telephony') b.add(rbox(1.2, 2.2, 0.25, 0.2), '#212529', 0, WALL_H + 1.9, BIZ.z1 - 0.6, { roof: true });
      else b.add(box(2.4, 1.6, 0.3), '#212529', 0, WALL_H + 1.95, BIZ.z1 - 0.6, { roof: true });
      if (pro) b.add(rbox(1.4, 1.8, 0.8), accent, 5.6, 1.05, -6.8);
      break;
    }
    case 'hacking': {
      for (let k = 0; k < 3 + extra * 2; k++) {
        b.add(box(0.9, 2.4, 0.9), '#111122', -6.2, 1.37, -6.8 + k * 1.2);
        for (let r = 0; r < 4; r++) b.add(box(0.05, 0.08, 0.6), glow(r % 2 ? '#39ff6a' : '#ff006e', 1.2), -5.73, 0.6 + r * 0.5, -6.8 + k * 1.2);
      }
      b.add(box(0.1, 0.1, 11), glow('#39ff6a', 1.4), BIZ.x0 + 0.25, 3.9, -2.5);
      b.add(box(0.1, 0.1, 11), glow('#39ff6a', 1.4), BIZ.x1 - 0.25, 3.9, -2.5);
      b.add(cyl(0.4, 0.35, 1.0, 10), '#495057', 6.5, 0.65, 5.5);
      b.add(cyl(0.4, 0.35, 1.0, 10), '#495057', 7.3, 0.65, 4.6);
      if (pro) b.add(rbox(1.6, 1.0, 1.0), '#212529', 4.5, 0.7, -6.8);
      break;
    }
    case 'cyber': {
      for (let k = 0; k < 2 + extra; k++) {
        b.add(rbox(1.0, 2.3, 0.9), '#f8f9fa', 6.1, 1.3, -6.8 + k * 1.3);
        b.add(box(0.05, 1.6, 0.5), glow('#00b4d8', 0.9), 5.58, 1.3, -6.8 + k * 1.3);
      }
      // shield logo on the roof
      b.add(cyl(1.1, 1.1, 0.25, 6), glow('#00b4d8', 0.5), 0, WALL_H + 2.15, BIZ.z1 - 0.8, { roof: true, rot: [Math.PI / 2, 0, 0] });
      b.add(rbox(2.2, 0.9, 1.0), '#f8f9fa', -5, 0.6, 0);
      if (pro) b.add(rbox(1.2, 1.5, 1.2), '#00b4d8', -5.8, 0.9, -6.6);
      break;
    }
    case 'cardealer': {
      const c1 = makeCar('#ff7a1a'); c1.position.set(-6.2, 0.15, 6.3); c1.rotation.y = 0.5; b.extra(c1);
      const c2 = makeCar('#3a86ff'); c2.position.set(6.2, 0.15, 6.3); c2.rotation.y = -0.5; b.extra(c2);
      if (lvl >= 3) { const c3 = makeCar('#ffd23f'); c3.position.set(-4.3, 0.17, -0.5); c3.rotation.y = 0.9; c3.scale.setScalar(0.85); b.extra(c3); }
      for (const fx of [-9.6, 9.6]) {
        b.add(cyl(0.06, 0.06, 4.5, 6), '#adb5bd', fx, 2.25, 8.0);
        b.add(geo('flag', () => new THREE.ConeGeometry(0.5, 1.4, 3)), toon(accent), fx + 0.5, 4.0, 8.0, { rot: [0, 0, -Math.PI / 2] });
      }
      b.add(rbox(2.4, 0.9, 1.1), '#f8f9fa', 4.8, 0.62, -1.0);
      if (pro) b.add(rbox(1.0, 1.4, 1.0), '#495057', 6.0, 0.85, -6.8);
      break;
    }
    case 'thief': {
      for (const [sx, sz] of [[-5.8, -6.8], [-4.6, -7.1], [-5.3, -5.9], [5.5, -6.9]]) {
        b.add(sph(0.5, 8), '#c2a878', sx, 0.62, sz, { scale: [1, 0.9, 1] });
        b.add(box(0.2, 0.05, 0.02), '#2d6a4f', sx, 0.9, sz + 0.48);
      }
      b.add(rbox(1.2, 1.2, 1.2), '#8a6b4e', 5.6, 0.77, -4.8);
      b.add(rbox(1.0, 1.0, 1.0), '#8a6b4e', 5.6, 1.9, -4.8);
      b.add(cyl(0.45, 0.4, 1.0, 10), '#495057', -6.5, 0.65, 5.5);
      b.add(box(1.4, 0.06, 1.4), '#5a4632', 6.5, 0.17, 6.0);
      break;
    }
    case 'farmer': {
      // crop rows in the yard and hay bales
      for (let r = 0; r < 4; r++) {
        for (const side of [-1, 1]) {
          b.add(box(4.6, 0.25, 0.6), '#6f4518', side * 6.6, 0.28, 4.2 + r * 1.2);
          for (let k = 0; k < 5; k++) b.add(sph(0.22, 6), r % 2 ? '#f77f00' : '#d62828', side * 6.6 - 1.8 + k * 0.9, 0.55, 4.2 + r * 1.2);
          for (let k = 0; k < 5; k++) b.add(geo('leaf', () => new THREE.ConeGeometry(0.15, 0.45, 5)), '#2d6a4f', side * 6.6 - 1.8 + k * 0.9 + 0.2, 0.62, 4.2 + r * 1.2);
        }
      }
      b.add(cyl(0.7, 0.7, 1.4, 12), '#e9c46a', -5.6, 0.87, -0.5, { rot: [0, 0, Math.PI / 2] });
      b.add(cyl(0.7, 0.7, 1.4, 12), '#e9c46a', -5.6, 0.87, 1.2, { rot: [0, 0, Math.PI / 2] });
      b.add(box(4, 0.9, 1.0), '#a47148', 5.0, 0.62, -6.8);
      for (let k = 0; k < 4; k++) b.add(sph(0.3, 8), ['#d62828', '#f77f00', '#90be6d', '#ffba08'][k], 3.7 + k * 0.85, 1.25, -6.8);
      // fence
      for (const side of [-1, 1]) for (let k = 0; k < 6; k++) b.add(box(0.12, 0.9, 0.12), '#f8f9fa', side * 10.6, 0.6, -7 + k * 3);
      if (pro) b.add(rbox(1.6, 1.2, 2.2), '#2a9d8f', -7.6, 0.9, 7.2);
      break;
    }
    case 'lawyer': {
      for (const cx of [-5.2, -2.6, 2.6, 5.2]) {
        b.add(cyl(0.32, 0.36, WALL_H, 12), '#f8f9fa', cx, WALL_H / 2, BIZ.z1 + 1.2);
      }
      b.add(box(12.4, 0.5, 1.6), '#f8f9fa', 0, WALL_H + 0.1, BIZ.z1 + 1.2);
      for (const side of [-1, 1]) {
        b.add(box(2.6, 3.0, 0.5), '#6f4518', 5.4 * side, 1.65, -7.5);
        for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) b.add(box(0.18, 0.5, 0.35), ['#9d0208', '#1d3557', '#2a9d8f', '#e9c46a'][(k + r) % 4], 5.4 * side - 1.0 + k * 0.4, 0.6 + r * 0.7, -7.35);
      }
      b.add(rbox(2.2, 0.85, 1.2), '#6f4518', 4.8, 0.6, -0.5);
      if (pro) b.add(rbox(1.0, 1.0, 1.0), '#ffc300', -5.5, 0.7, 0.5);
      break;
    }
    case 'beauty': {
      const chairs = lvl >= 3 ? [-1.5, 1.5] : [0];
      for (const side of [-1, 1]) {
        for (const off of chairs) {
          b.add(rbox(0.9, 0.5, 0.9), '#ff8fab', 5.9 * side, 0.6, off - 0.5);
          b.add(rbox(0.9, 0.9, 0.2), '#ff8fab', 6.25 * side, 1.1, off - 0.5, { rot: [0, Math.PI / 2, 0] });
          b.add(box(0.06, 1.2, 0.9), glow('#cdeffd', 0.3), (BIZ.x1 - 0.25) * side, 2.1, off - 0.5);
          if (lvl >= 2) b.add(sph(0.45, 10), '#e9ecef', 6.1 * side, 1.95, off - 0.5, { scale: [1, 0.75, 1] });
        }
      }
      for (let k = 0; k < 5; k++) b.add(cyl(0.1, 0.1, 0.35, 8), ['#ff70a6', '#ffd6e0', '#c77dff', '#ffffff', '#ffafcc'][k], -6.4 + k * 0.35, 1.45, -7.4);
      b.add(box(2.4, 0.1, 0.5), '#ffffff', -5.7, 1.25, -7.4);
      if (pro) b.add(rbox(1.0, 1.6, 0.8), '#ff70a6', 4.2, 0.95, -6.9);
      break;
    }
    case 'gym': {
      b.add(rbox(2.2, 0.35, 0.7), '#212529', -5.2, 0.55, -0.6);
      b.add(cyl(0.05, 0.05, 2.4, 6), '#adb5bd', -5.2, 1.4, -0.6, { rot: [0, 0, Math.PI / 2] });
      for (const side of [-1, 1]) b.add(cyl(0.35, 0.35, 0.12, 14), '#111', -5.2 + side * 1.1, 1.4, -0.6, { rot: [0, 0, Math.PI / 2] });
      b.add(rbox(2.4, 0.4, 0.9), '#495057', 5.2, 0.4, -0.5);
      b.add(box(0.1, 1.2, 0.9), '#495057', 6.3, 1.0, -0.5);
      b.add(cyl(0.3, 0.3, 1.2, 12), '#d00000', 5.2, 2.2, 1.9);
      b.add(cyl(0.03, 0.03, 1.4, 4), '#6c757d', 5.2, 3.5, 1.9);
      if (lvl >= 3) for (let k = 0; k < 5; k++) b.add(cyl(0.12, 0.12, 0.5, 8), '#212529', -6.4 + k * 0.5, 1.0, -7.3, { rot: [0, 0, Math.PI / 2] });
      // dumbbell sign on the roof
      b.add(cyl(0.12, 0.12, 3.2, 8), '#212529', 0, WALL_H + 2.1, BIZ.z1 - 0.6, { roof: true, rot: [0, 0, Math.PI / 2] });
      for (const side of [-1, 1]) b.add(cyl(0.7, 0.7, 0.4, 14), '#ffbe0b', side * 1.5, WALL_H + 2.1, BIZ.z1 - 0.6, { roof: true, rot: [0, 0, Math.PI / 2] });
      if (pro) b.add(rbox(1.0, 1.8, 1.6), '#ffbe0b', -6.1, 1.05, -6.8);
      break;
    }
    case 'scam': {
      const desks = lvl >= 3 ? [[-5, -0.8], [-5, 1.4], [5, -0.8], [5, 1.4]] : [[-5, -0.8], [5, -0.8]];
      for (const [dx, dz] of desks) {
        b.add(box(2.4, 0.8, 1.0), '#ced4da', dx, 0.57, dz);
        for (const k of [-0.6, 0.6]) {
          b.add(box(0.5, 0.35, 0.05), '#212529', dx + k, 1.2, dz - 0.25);
          b.add(geo('headset', () => new THREE.TorusGeometry(0.12, 0.025, 6, 12, Math.PI)), '#111', dx + k, 1.05, dz + 0.2);
        }
      }
      b.add(box(5, 1.2, 0.2), '#e9ecef', 0, 2.8, -7.7);
      if (pro) b.add(rbox(1.2, 1.2, 1.2), '#6c757d', 6.0, 0.8, -6.8);
      break;
    }
    default: break;
  }
}

/** An empty plot: an old closed shop with a "for rent" sign (same walls as a business, door shut). */
export function buildVacant(signText) {
  const b = new Builder();
  const { x0, x1, z0, z1, doorHalf } = BIZ;
  const cz = (z0 + z1) / 2, depth = z1 - z0, width = x1 - x0, t = 0.4;
  const wall = '#b9b0a0', dark = '#5f5a52', base = '#7c776f', frame = '#4a4d50';
  b.add(box(LOT.w, 0.06, LOT.d), '#8f8a80', 0, 0.13, 0, { surf: SURF.concrete });
  b.add(box(3.2, 0.07, 5.8), '#878279', 0, 0.15, 6.0, { surf: SURF.paving });
  const PL = { surf: SURF.plaster }, ST = { surf: SURF.stone };
  b.add(box(width, WALL_H, t), wall, 0, WALL_H / 2, z0, PL);
  b.add(box(t, WALL_H, depth), wall, x0, WALL_H / 2, cz, PL);
  b.add(box(t, WALL_H, depth), wall, x1, WALL_H / 2, cz, PL);
  const segW = (x1 - x0) / 2 - doorHalf, segX = doorHalf + segW / 2;
  for (const side of [-1, 1]) {
    b.add(box(segW, WALL_H, t), wall, segX * side, WALL_H / 2, z1, PL);
    // boarded-up shop window in its old frame, with a stone sill
    b.add(box(2.7, 1.8, 0.1), frame, segX * side, 2.0, z1 + 0.2);
    b.add(box(2.4, 1.5, 0.08), '#2c2f36', segX * side, 2.0, z1 + 0.24);
    for (let k = 0; k < 3; k++) b.add(box(2.7, 0.24, 0.06), k === 1 ? '#8d6a4a' : '#9a7652', segX * side, 1.5 + k * 0.5, z1 + 0.3, { rot: [0, 0, (k - 1) * 0.18] });
    b.add(box(2.9, 0.1, 0.34), '#a39d92', segX * side, 1.05, z1 + 0.3, ST);
    // a stone plinth along the front
    b.add(box(segW + 0.06, 0.5, 0.1), base, segX * side, 0.4, z1 + 0.24, ST);
  }
  // side walls: two old windows each, shuttered from inside
  for (const side of [-1, 1]) {
    for (const z of [cz - depth * 0.22, cz + depth * 0.22]) {
      const x = (side < 0 ? x0 : x1) + side * 0.22;
      b.add(box(0.1, 1.7, 1.6), frame, x, 2.4, z);
      b.add(box(0.08, 1.45, 1.36), '#3a3e44', x + side * 0.03, 2.4, z);
      for (let k = 0; k < 6; k++) b.add(box(0.04, 0.05, 1.36), '#565a5f', x + side * 0.07, 1.8 + k * 0.24, z);
      b.add(box(0.3, 0.09, 1.85), '#a39d92', x + side * 0.06, 1.5, z, ST);
    }
    b.add(box(t + 0.1, 0.5, depth), base, side < 0 ? x0 : x1, 0.25, cz, ST);
  }
  b.add(box(width + 0.1, 0.5, t + 0.1), base, 0, 0.25, z0, ST);
  // corner pilasters and a moulded cornice under the parapet coping
  for (const [px, pz] of [[x0, z1], [x1, z1], [x0, z0], [x1, z0]]) b.add(box(0.62, WALL_H, 0.62), '#ada492', px, WALL_H / 2, pz, PL);
  b.add(box(width + 0.5, 0.22, 0.3), '#c4bcae', 0, WALL_H - 0.55, z1 + 0.18, PL);
  b.add(box(width + 0.7, 0.12, 0.42), '#c9c1b3', 0, WALL_H - 0.38, z1 + 0.2, PL);
  // downpipes at the front corners, and a rusty frame where the awning used to be
  for (const side of [-1, 1]) b.add(cyl(0.05, 0.05, WALL_H, 8), '#5e5a55', side * (width / 2 + 0.38), WALL_H / 2, z1 + 0.38);
  b.add(box(doorHalf * 2 + 1.6, 0.06, 0.06), '#6b4a36', 0, 3.25, z1 + 0.9);
  for (const side of [-1, 1]) b.add(box(0.05, 0.05, 0.95), '#6b4a36', side * (doorHalf + 0.8), 3.25, z1 + 0.44, { rot: [0.35, 0, 0] });
  b.add(box(doorHalf * 2, WALL_H - 3.0, t), wall, 0, 3.0 + (WALL_H - 3.0) / 2, z1, PL);
  for (let y = 0.25; y < 3; y += 0.36) b.add(box(doorHalf * 2, 0.32, 0.12), y % 0.72 < 0.36 ? '#7d8590' : '#6f7782', 0, y + 0.1, z1, { surf: SURF.metal });
  b.add(box(doorHalf * 2 + 0.3, 0.3, 0.3), '#55595e', 0, 3.1, z1 + 0.06);
  b.add(box(width + 0.6, 0.35, depth + 0.6), dark, 0, WALL_H + 0.17, cz, { roof: true });
  // on the flat roof: a parapet, an old air handler and a vent pipe
  b.add(box(width + 0.6, 0.45, 0.25), '#a39b8c', 0, WALL_H + 0.55, z1 + 0.18, { roof: true, surf: SURF.plaster });
  b.add(box(width + 0.6, 0.45, 0.25), '#a39b8c', 0, WALL_H + 0.55, z0 - 0.18, { roof: true, surf: SURF.plaster });
  b.add(box(2.0, 1.1, 1.4), '#9a9c9b', -3.5, WALL_H + 0.9, cz - 1.5, { roof: true, surf: SURF.metal });
  b.add(cyl(0.15, 0.15, 1.2, 10), '#6d6f70', 4.2, WALL_H + 0.95, cz + 1.0, { roof: true });
  const tex = textTexture([signText], { w: 1024, h: 236, bg: '#f7f6f2', fg: '#c62828', border: '#c62828', radius: 14 });
  const sign = new THREE.Mesh(geo('vacantSign', () => new THREE.PlaneGeometry(5, 1.15)), new THREE.MeshBasicMaterial({ map: tex }));
  sign.position.set(0, 3.56, z1 + 0.25);
  sign.userData.dynamic = true;
  b.group.add(sign);
  const merged = compactGroup(b.group);
  const roof = compactGroup(b.roof);
  roof.name = 'roof';
  merged.add(roof);
  merged.userData.roof = roof;
  merged.userData.staff = [];
  return merged;
}
