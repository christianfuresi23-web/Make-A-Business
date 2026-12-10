// The city: roads, sidewalks, buildings, parks, props, business plots, outskirts and cosmetic traffic.
import * as THREE from 'three';
import { CITY, PITCH, HALF, LOT, roadLines, plotToWorld, BIZ } from '../sim/citygen.js';
import { toon, glow, VERTEX_TOON, gradientMap, textTexture, basic } from './materials.js';
import { makeCar, makeFountain, makeBench, makeCrate, makeBeacon } from './props.js';
import { buildBusiness, buildVacant, mix } from './buildings.js';
import { Batcher, Instancer } from './batch.js';
import { Rng } from '../util.js';
import { t, getLanguage } from '../i18n.js';

const ROAD_EXTEND = 480; // roads leave town into the countryside
const SIDEWALK = '#cfc8bd';
const INNER = {
  residential: '#9ccc65', downtown: '#bdb6ac', commercial: '#c9c2b6', shops: '#c9c2b6', industrial: '#9a9a92',
  police: '#b9b4ab', park: '#8bc34a', plaza: '#e3d5b8',
};

const windowMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), emissive: '#ffe1a0', emissiveIntensity: 0 });
const markMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const bulbMat = new THREE.MeshToonMaterial({ color: '#fff3b0', gradientMap: gradientMap(), emissive: '#ffd98a', emissiveIntensity: 0.2 });

export class CityView {
  constructor(city, { onHonk } = {}) {
    this.city = city;
    this.root = new THREE.Group();
    this.root.name = 'city';
    this.rng = new Rng(city.seed ^ 0x5eed);
    this.onHonk = onHonk;
    this.plotGroups = new Map(); // plot index -> { group, sig, biz }
    this.time = 0;
    this.buildGround();
    this.buildMarkings();
    this.buildBlocks();
    this.buildVegetation();
    this.buildProps();
    this.buildOutskirts();
    this.buildTraffic();
    this.buildGarage();
    for (const p of city.plots) this.setPlot(p.index, null);
    this.myBeacon = makeBeacon('#ffd23f', 70);
    this.myBeacon.visible = false;
    this.root.add(this.myBeacon);
    this.dropBeacon = makeBeacon('#39ff6a', 90);
    this.dropBeacon.visible = false;
    this.root.add(this.dropBeacon);
    // one warm light that follows you into whichever shop you are in (always in the scene: no shader rebuilds)
    this.innerLight = new THREE.PointLight('#fff1dc', 0, 17, 1.2);
    this.innerLight.position.set(0, -50, 0);
    this.root.add(this.innerLight);
  }

  // ------------------------------------------------------------------ static world
  buildGround() {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), toon('#86b85a'));
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.05;
    grass.receiveShadow = true;
    this.root.add(grass);
    const asphalt = toon('#4a4e5a');
    const city = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), asphalt);
    city.rotation.x = -Math.PI / 2;
    city.position.y = -0.005;
    city.receiveShadow = true;
    this.root.add(city);
    // roads that leave town
    const b = new Batcher();
    for (const r of roadLines()) {
      for (const s of [-1, 1]) {
        b.quad(r, -0.004, s * (HALF + (ROAD_EXTEND - HALF) / 2), CITY.road, ROAD_EXTEND - HALF, '#4a4e5a');
        b.quad(s * (HALF + (ROAD_EXTEND - HALF) / 2), -0.004, r, ROAD_EXTEND - HALF, CITY.road, '#4a4e5a');
      }
    }
    const m = b.build(VERTEX_TOON, { cast: false });
    this.root.add(m);
  }

  buildMarkings() {
    const b = new Batcher();
    const lines = roadLines();
    const hr = CITY.road / 2;
    const nearCross = (v) => lines.some((r) => Math.abs(v - r) < hr + 1.5);
    for (const r of lines) {
      for (let s = -ROAD_EXTEND; s < ROAD_EXTEND; s += 5) {
        const c = s + 1.25;
        if (Math.abs(c) < HALF && nearCross(c)) continue;
        b.quad(c, 0.012, r, 2.5, 0.22, '#f4f1de');
        b.quad(r, 0.012, c, 0.22, 2.5, '#f4f1de');
      }
    }
    // zebra crossings on every side of every intersection
    for (const rx of lines) for (const rz of lines) {
      for (let k = -4; k <= 4; k++) {
        const o = k * 1.25;
        b.quad(rx + o, 0.014, rz - hr - 1.4, 0.65, 2.4, '#f8f9fa');
        b.quad(rx + o, 0.014, rz + hr + 1.4, 0.65, 2.4, '#f8f9fa');
        b.quad(rx - hr - 1.4, 0.014, rz + o, 2.4, 0.65, '#f8f9fa');
        b.quad(rx + hr + 1.4, 0.014, rz + o, 2.4, 0.65, '#f8f9fa');
      }
    }
    const m = b.build(markMat, { cast: false });
    this.root.add(m);
  }

  buildBlocks() {
    const chunks = new Map();
    const chunk = (i, j) => {
      const k = `${Math.floor(i / 3)},${Math.floor(j / 3)}`;
      if (!chunks.has(k)) chunks.set(k, { solid: new Batcher(), win: new Batcher() });
      return chunks.get(k);
    };
    const r = this.rng;
    const sw = CITY.sidewalk;
    this.lampSpots = [];
    for (const blk of this.city.blocks) {
      const { solid, win } = chunk(blk.i, blk.j);
      // sidewalk slab with a curb and the inner area
      solid.aabb(blk.x0, 0, blk.z0, blk.x1, 0.12, blk.z1, SIDEWALK);
      solid.aabb(blk.x0 + sw, 0.12, blk.z0 + sw, blk.x1 - sw, 0.135, blk.z1 - sw, INNER[blk.kind] || '#9ccc65');
      for (const [x0, z0, x1, z1] of [[blk.x0, blk.z0, blk.x1, blk.z0 + 0.25], [blk.x0, blk.z1 - 0.25, blk.x1, blk.z1], [blk.x0, blk.z0, blk.x0 + 0.25, blk.z1], [blk.x1 - 0.25, blk.z0, blk.x1, blk.z1]]) {
        solid.aabb(x0, 0, z0, x1, 0.16, z1, '#a8a196');
      }
      // street lamps along the sidewalk
      const inset = 0.7;
      const fronts = this.city.plots.filter((p) => p.i === blk.i && p.j === blk.j).map((p) => plotToWorld(p, 0, LOT.d / 2));
      if (this.city.garage) fronts.push([this.city.garage.x, this.city.garage.z]); // keep lamps away from the garage sign
      const ok = (x, z) => fronts.every(([fx, fz]) => Math.hypot(fx - x, fz - z) > 7);
      for (let s = 12; s < CITY.block - 8; s += 16) {
        for (const spot of [[blk.x0 + s, blk.z0 + inset, Math.PI], [blk.x0 + s, blk.z1 - inset, 0], [blk.x0 + inset, blk.z0 + s, -Math.PI / 2], [blk.x1 - inset, blk.z0 + s, Math.PI / 2]]) {
          if (ok(spot[0], spot[1])) this.lampSpots.push(spot);
        }
      }
      if (blk.kind === 'plaza') {
        for (let a = 0; a < 6; a++) for (let c = 0; c < 6; c++) {
          if ((a + c) % 2) solid.aabb(blk.x0 + sw + a * 8.33, 0.135, blk.z0 + sw + c * 8.33, blk.x0 + sw + (a + 1) * 8.33, 0.14, blk.z0 + sw + (c + 1) * 8.33, '#d9c7a3');
        }
      }
      if (blk.kind === 'park') {
        // paths
        const mx = (blk.x0 + blk.x1) / 2, mz = (blk.z0 + blk.z1) / 2;
        solid.aabb(blk.x0 + sw, 0.135, mz - 1.5, blk.x1 - sw, 0.14, mz + 1.5, '#e3d5b8');
        solid.aabb(mx - 1.5, 0.135, blk.z0 + sw, mx + 1.5, 0.14, blk.z1 - sw, '#e3d5b8');
      }
      for (const bd of blk.buildings) this.buildBuilding(solid, win, blk, bd, r);
    }
    for (const { solid, win } of chunks.values()) {
      this.root.add(solid.build(VERTEX_TOON));
      if (win.count) this.root.add(win.build(windowMat, { cast: false }));
    }
  }

  buildBuilding(b, w, blk, bd, r) {
    const { x0, z0, x1, z1, h, color } = bd;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
    const y0 = 0.12;
    const dark = mix(color, '#000000', 0.25);
    const glass = '#7fb7d9';
    // which side faces the closest street
    const dists = { n: z0 - blk.z0, s: blk.z1 - z1, w: x0 - blk.x0, e: blk.x1 - x1 };
    const face = Object.entries(dists).sort((a, c) => a[1] - c[1])[0][0];
    const winRow = (yy, hh, inset = 0.06, every = 3.2, pw = 1.6) => {
      // windows on all four facades
      for (let x = x0 + every / 2; x < x1 - 0.8; x += every) {
        w.box(x, yy, z0 - inset, pw, hh, 0.1, glass);
        w.box(x, yy, z1 + inset, pw, hh, 0.1, glass);
      }
      for (let z = z0 + every / 2; z < z1 - 0.8; z += every) {
        w.box(x0 - inset, yy, z, 0.1, hh, pw, glass);
        w.box(x1 + inset, yy, z, 0.1, hh, pw, glass);
      }
    };
    // a framed window on a facade: frame and sill (solid), glass (lit at night)
    const framed = (fx, fy, fz, axis, pw, ph, out, frame = '#f8f9fa', shutter = null) => {
      const along = axis === 'x';
      b.box(fx, fy, fz, along ? pw + 0.32 : 0.08, ph + 0.32, along ? 0.08 : pw + 0.32, frame);
      w.box(fx + (along ? 0 : out * 0.05), fy, fz + (along ? out * 0.05 : 0), along ? pw : 0.06, ph, along ? 0.06 : pw, glass);
      b.box(fx + (along ? 0 : out * 0.12), fy - ph / 2 - 0.14, fz + (along ? out * 0.12 : 0), along ? pw + 0.5 : 0.26, 0.12, along ? 0.26 : pw + 0.5, frame);
      if (shutter) for (const sd of [-1, 1]) {
        const o = (pw / 2 + 0.38) * sd;
        b.box(fx + (along ? o : out * 0.04), fy, fz + (along ? out * 0.04 : o), along ? 0.42 : 0.06, ph + 0.1, along ? 0.06 : 0.42, shutter);
      }
    };
    // facade helpers: face -> [outward sign, axis, fixed coordinate, from, to]
    const faces = { n: [-1, 'x', z0, x0, x1], s: [1, 'x', z1, x0, x1], w: [-1, 'z', x0, z0, z1], e: [1, 'z', x1, z0, z1] };
    if (bd.tower) {
      const trimC = mix(color, '#ffffff', 0.35), deep = mix(color, '#000000', 0.4);
      const floorH = 3.6, top = h - (h > 30 ? 4 : 0);
      b.aabb(x0, y0, z0, x1, y0 + top, z1, color);
      // podium with a glass lobby on the street side
      b.aabb(x0 - 0.2, y0, z0 - 0.2, x1 + 0.2, y0 + 4.2, z1 + 0.2, deep);
      b.aabb(x0 - 0.35, y0 + 4.2, z0 - 0.35, x1 + 0.35, y0 + 4.5, z1 + 0.35, trimC);
      // curtain wall: a glass band per floor, slab lines and vertical mullions
      for (let y = 5.4; y < top - 1.5; y += floorH) {
        w.box(cx, y0 + y + 0.9, z0 - 0.06, W - 0.6, 2.2, 0.1, glass);
        w.box(cx, y0 + y + 0.9, z1 + 0.06, W - 0.6, 2.2, 0.1, glass);
        w.box(x0 - 0.06, y0 + y + 0.9, cz, 0.1, 2.2, D - 0.6, glass);
        w.box(x1 + 0.06, y0 + y + 0.9, cz, 0.1, 2.2, D - 0.6, glass);
        b.aabb(x0 - 0.16, y0 + y - 0.35, z0 - 0.16, x1 + 0.16, y0 + y - 0.05, z1 + 0.16, trimC);
      }
      const mull = 2.6, mh = top - 5;
      for (let x = x0 + mull; x < x1 - 0.5; x += mull) {
        b.box(x, y0 + 4.5 + mh / 2, z0 - 0.12, 0.16, mh, 0.2, deep);
        b.box(x, y0 + 4.5 + mh / 2, z1 + 0.12, 0.16, mh, 0.2, deep);
      }
      for (let z = z0 + mull; z < z1 - 0.5; z += mull) {
        b.box(x0 - 0.12, y0 + 4.5 + mh / 2, z, 0.2, mh, 0.16, deep);
        b.box(x1 + 0.12, y0 + 4.5 + mh / 2, z, 0.2, mh, 0.16, deep);
      }
      // corner pilasters
      for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b.box(px, y0 + top / 2, pz, 0.7, top, 0.7, trimC);
      // crown: a setback on the tallest towers, then a parapet
      if (top < h) {
        b.aabb(x0 + 2, y0 + top, z0 + 2, x1 - 2, y0 + h, z1 - 2, mix(color, '#ffffff', 0.15));
        b.aabb(x0 - 0.2, y0 + top, z0 - 0.2, x1 + 0.2, y0 + top + 0.5, z1 + 0.2, trimC);
        for (let y = top + 1; y < h - 0.8; y += 1.6) w.box(cx, y0 + y, z0 + 1.94, W - 5, 0.9, 0.1, glass);
      }
      b.aabb(x0 + (top < h ? 1.7 : -0.3), y0 + h, z0 + (top < h ? 1.7 : -0.3), x1 - (top < h ? 1.7 : -0.3), y0 + h + 0.7, z1 - (top < h ? 1.7 : -0.3), deep);
      // roof gear
      if (r.chance(0.7)) b.boxB(cx + r.float(-W / 5, W / 5), y0 + h + 0.7, cz + r.float(-D / 5, D / 5), 3, 1.6, 2.4, '#dee2e6');
      if (r.chance(0.5)) { b.boxB(cx - W / 5, y0 + h + 0.7, cz + D / 6, 2.2, 2.6, 2.2, '#8d6e63'); b.boxB(cx - W / 5, y0 + h + 3.3, cz + D / 6, 2.5, 0.3, 2.5, '#5d4037'); }
      if (r.chance(0.5)) b.boxB(cx + W / 6, y0 + h + 0.7, cz - D / 6, 0.25, r.float(5, 10), 0.25, '#adb5bd');
      // entrance with a canopy
      const [sg, ax, fixed] = faces[face];
      if (ax === 'x') {
        w.box(cx, y0 + 2.0, fixed + sg * 0.25, W * 0.55, 3.0, 0.1, glass);
        b.box(cx, y0 + 3.7, fixed + sg * 1.3, 6, 0.25, 2.6, trimC);
      } else {
        w.box(fixed + sg * 0.25, y0 + 2.0, cz, 0.1, 3.0, D * 0.55, glass);
        b.box(fixed + sg * 1.3, y0 + 3.7, cz, 2.6, 0.25, 6, trimC);
      }
      this.doorOn(b, face, x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2, y0, 2.8, 2.6, '#22313f');
    } else if (bd.roof) {
      // a house: plinth, cornice, framed windows (shutters on some), porch over the door, chimney, a balcony on two-storey ones
      b.aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.aabb(x0 - 0.12, y0, z0 - 0.12, x1 + 0.12, y0 + 0.7, z1 + 0.12, dark);
      b.aabb(x0 - 0.16, y0 + h - 0.25, z0 - 0.16, x1 + 0.16, y0 + h, z1 + 0.16, '#f8f9fa');
      const alongX = W >= D;
      b.gable(cx, y0 + h, cz, W + 1.0, D + 1.0, Math.min(W, D) * 0.32, bd.roof, alongX);
      if (r.chance(0.6)) b.boxB(cx + (alongX ? W / 4 : 0), y0 + h, cz + (alongX ? 0 : D / 4), 0.9, 2.9, 0.9, '#8d5524');
      const shutter = r.chance(0.55) ? r.pick(['#2a9d8f', '#264653', '#e76f51', '#6d597a', '#ffffff']) : null;
      const rows = h > 6.6 ? [y0 + 2.3, y0 + 5.0] : [y0 + 2.3];
      const opp = { n: 's', s: 'n', w: 'e', e: 'w' }[face];
      for (const [fk, [sg, ax, fixed, from, to]] of Object.entries(faces)) {
        const len = to - from, n = Math.max(1, Math.floor(len / 3.6));
        for (let k = 0; k < n; k++) {
          const at = from + (len * (k + 0.5)) / n;
          for (const yy of rows) {
            if (fk === face && yy === rows[0] && Math.abs(at - (ax === 'x' ? cx : cz)) < 1.6) continue; // the door goes there
            const sh = fk === face || fk === opp ? shutter : null;
            if (ax === 'x') framed(at, yy, fixed + sg * 0.04, 'x', 1.3, 1.25, sg, '#f8f9fa', sh);
            else framed(fixed + sg * 0.04, yy, at, 'z', 1.3, 1.25, sg, '#f8f9fa', sh);
          }
        }
      }
      // door with a little porch roof and a step
      const [sg, ax, fixed] = faces[face];
      if (ax === 'x') {
        b.box(cx, y0 + 0.1, fixed + sg * 0.6, 2.2, 0.2, 1.2, '#ced4da');
        b.box(cx, y0 + 2.75, fixed + sg * 0.75, 2.4, 0.16, 1.5, bd.roof);
        for (const sd of [-1, 1]) b.box(cx + sd * 1.05, y0 + 1.35, fixed + sg * 1.35, 0.14, 2.7, 0.14, '#f8f9fa');
        if (h > 6.6) { b.box(cx, y0 + 3.85, fixed + sg * 0.6, 3.2, 0.14, 1.2, '#f8f9fa'); b.box(cx, y0 + 4.35, fixed + sg * 1.15, 3.2, 0.8, 0.08, '#e9ecef'); }
      } else {
        b.box(fixed + sg * 0.6, y0 + 0.1, cz, 1.2, 0.2, 2.2, '#ced4da');
        b.box(fixed + sg * 0.75, y0 + 2.75, cz, 1.5, 0.16, 2.4, bd.roof);
        for (const sd of [-1, 1]) b.box(fixed + sg * 1.35, y0 + 1.35, cz + sd * 1.05, 0.14, 2.7, 0.14, '#f8f9fa');
        if (h > 6.6) { b.box(fixed + sg * 0.6, y0 + 3.85, cz, 1.2, 0.14, 3.2, '#f8f9fa'); b.box(fixed + sg * 1.15, y0 + 4.35, cz, 0.08, 0.8, 3.2, '#e9ecef'); }
      }
      this.doorOn(b, face, x0, z0, x1, z1, y0, 2.2, 1.2, r.pick(['#7f5539', '#264653', '#9d0208', '#3d405b']));
    } else if (bd.shop) {
      // a corner shop: shop window, awning, a sign band, framed windows upstairs and a cornice
      b.aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.aabb(x0 - 0.25, y0 + h - 0.1, z0 - 0.25, x1 + 0.25, y0 + h + 0.45, z1 + 0.25, '#f8f9fa');
      b.aabb(x0 - 0.12, y0, z0 - 0.12, x1 + 0.12, y0 + 0.5, z1 + 0.12, dark);
      const aw = bd.awning;
      const [sg, ax, fixed] = faces[face];
      if (ax === 'x') {
        const z = fixed + sg * 0.07;
        w.box(cx, y0 + 1.75, z, W - 3, 2.3, 0.1, glass);
        b.box(cx, y0 + 1.75, z - sg * 0.02, W - 2.6, 2.7, 0.06, '#1b1530');
        for (let k = 0; k < 7; k++) b.box(cx - (W - 1.2) / 2 + ((W - 1.2) * (k + 0.5)) / 7, y0 + 3.35, z + sg * 0.85, (W - 1.2) / 7 - 0.02, 0.1, 1.8, k % 2 ? '#ffffff' : aw, 0, sg * 0.32, 0);
        b.box(cx, y0 + 4.2, z + sg * 0.05, W * 0.7, 0.9, 0.14, mix(aw, '#ffffff', 0.55));
      } else {
        const x = fixed + sg * 0.07;
        w.box(x, y0 + 1.75, cz, 0.1, 2.3, D - 3, glass);
        b.box(x - sg * 0.02, y0 + 1.75, cz, 0.06, 2.7, D - 2.6, '#1b1530');
        for (let k = 0; k < 7; k++) b.box(x + sg * 0.85, y0 + 3.35, cz - (D - 1.2) / 2 + ((D - 1.2) * (k + 0.5)) / 7, 1.8, 0.1, (D - 1.2) / 7 - 0.02, k % 2 ? '#ffffff' : aw, 0, 0, -sg * 0.32);
        b.box(x + sg * 0.05, y0 + 4.2, cz, 0.14, 0.9, D * 0.7, mix(aw, '#ffffff', 0.55));
      }
      if (h > 6.5) {
        const [, , , from, to] = faces[face];
        const len = to - from, n = Math.max(2, Math.floor(len / 3.4));
        for (let k = 0; k < n; k++) {
          const at = from + (len * (k + 0.5)) / n;
          if (ax === 'x') framed(at, y0 + h - 1.9, fixed + sg * 0.04, 'x', 1.2, 1.3, sg);
          else framed(fixed + sg * 0.04, y0 + h - 1.9, at, 'z', 1.2, 1.3, sg);
        }
      }
    } else if (bd.warehouse) {
      b.aabb(x0, y0, z0, x1, y0 + h, z1, color);
      for (let y = 1.2; y < h - 0.5; y += 1.2) b.aabb(x0 - 0.05, y0 + y, z0 - 0.05, x1 + 0.05, y0 + y + 0.12, z1 + 0.05, dark);
      b.gable(cx, y0 + h, cz, W + 0.6, D + 0.6, 1.6, mix(color, '#000000', 0.35), W >= D);
      this.doorOn(b, face, x0, z0, x1, z1, y0, 4.5, 5, '#6c757d');
      winRow(y0 + h - 1.8, 0.8, 0.06, 5, 2.4);
    } else if (bd.police) {
      b.aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.aabb(x0 - 0.1, y0 + 3.4, z0 - 0.1, x1 + 0.1, y0 + 4.0, z1 + 0.1, '#f8f9fa');
      b.aabb(x0 - 0.3, y0 + h, z0 - 0.3, x1 + 0.3, y0 + h + 0.6, z1 + 0.3, '#293241');
      winRow(y0 + 2, 1.3, 0.06, 3.5, 1.8);
      winRow(y0 + 6.5, 1.3, 0.06, 3.5, 1.8);
      // steps and door facing east
      b.aabb(x1, y0, cz - 3, x1 + 1.6, y0 + 0.25, cz + 3, '#dee2e6');
      b.aabb(x1 + 0.02, y0, cz - 1.6, x1 + 0.12, y0 + 3, cz + 1.6, '#1d3557');
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.8), new THREE.MeshBasicMaterial({ map: textTexture('POLICE', { w: 512, h: 100, bg: '#1d3557', fg: '#ffffff', border: '#f8f9fa' }) }));
      sign.position.set(x1 + 0.2, y0 + 8.9, cz);
      sign.rotation.y = Math.PI / 2;
      this.root.add(sign);
      this.policeLights = [];
      for (const [k, c] of [[-1, '#ff2d2d'], [1, '#2d6bff']]) {
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 1.2), glow(c, 1.2).clone());
        l.position.set(x1 - 1, y0 + h + 0.9, cz + k * 1.2);
        this.root.add(l);
        this.policeLights.push(l);
      }
    }
  }

  doorOn(b, face, x0, z0, x1, z1, y0, h, w, color) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (face === 'n') b.box(cx, y0 + h / 2, z0 - 0.06, w, h, 0.14, color);
    if (face === 's') b.box(cx, y0 + h / 2, z1 + 0.06, w, h, 0.14, color);
    if (face === 'w') b.box(x0 - 0.06, y0 + h / 2, cz, 0.14, h, w, color);
    if (face === 'e') b.box(x1 + 0.06, y0 + h / 2, cz, 0.14, h, w, color);
  }

  buildVegetation() {
    const r = new Rng(this.city.seed ^ 0x7733);
    const trunk = new Instancer(new THREE.CylinderGeometry(0.18, 0.26, 1.8, 7), toon('#7f5539'));
    const crown = new Instancer(new THREE.IcosahedronGeometry(1.4, 0), toon('#ffffff'), { colors: true });
    const crown2 = new Instancer(new THREE.IcosahedronGeometry(0.95, 0), toon('#ffffff'), { colors: true });
    const greens = ['#52b788', '#40916c', '#74c69d', '#2d6a4f', '#95d5b2', '#6a994e'];
    for (const blk of this.city.blocks) {
      for (const [x, z] of blk.trees) {
        const s = r.float(0.85, 1.35), ry = r.float(0, Math.PI * 2);
        const c = blk.kind === 'park' && r.chance(0.15) ? r.pick(['#f4a261', '#e76f51', '#ffb4a2']) : r.pick(greens);
        trunk.add(x, 0.12 + 0.9 * s, z, ry, s);
        crown.add(x, 0.12 + 2.6 * s, z, ry, s, s, s, c);
        crown2.add(x + 0.5 * s, 0.12 + 3.4 * s, z + 0.2 * s, ry, s, s, s, c);
      }
    }
    // hedges and flower beds in residential blocks
    this.root.add(trunk.build(), crown.build(), crown2.build());
    // street lamps
    const pole = new Instancer(new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6).translate(0, 2.1, 0), toon('#3d405b'));
    const arm = new Instancer(new THREE.BoxGeometry(0.1, 0.1, 1.0).translate(0, 4.15, 0.45), toon('#3d405b'));
    const bulb = new Instancer(new THREE.BoxGeometry(0.34, 0.12, 0.5).translate(0, 4.05, 0.9), bulbMat);
    for (const [x, z, ry] of this.lampSpots) {
      pole.add(x, 0.12, z, ry);
      arm.add(x, 0.12, z, ry);
      bulb.add(x, 0.12, z, ry);
    }
    this.root.add(pole.build(), arm.build(), bulb.build({ cast: false }));
  }

  buildProps() {
    this.fountains = [];
    for (const blk of this.city.blocks) {
      for (const pr of blk.props) {
        if (pr.type === 'fountain') {
          const f = makeFountain();
          f.position.set(pr.x, 0.12, pr.z);
          this.root.add(f);
          this.fountains.push(f);
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            const bench = makeBench();
            bench.position.set(pr.x + Math.cos(a) * 9, 0.12, pr.z + Math.sin(a) * 9);
            bench.rotation.y = -a - Math.PI / 2;
            this.root.add(bench);
          }
        }
        if (pr.type === 'pond') {
          const rim = new THREE.Mesh(new THREE.CylinderGeometry(pr.r, pr.r + 0.4, 0.5, 28), toon('#b7b7a4'));
          rim.position.set(pr.x, 0.3, pr.z);
          rim.receiveShadow = true;
          const water = new THREE.Mesh(new THREE.CylinderGeometry(pr.r - 0.5, pr.r - 0.5, 0.1, 28), toon('#4cc9f0', { emissive: '#0077b6', emissiveIntensity: 0.2 }));
          water.position.set(pr.x, 0.52, pr.z);
          this.root.add(rim, water);
          // ducks
          for (let k = 0; k < 3; k++) {
            const d = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), toon('#ffd166'));
            d.position.set(pr.x + (k - 1) * 2.5, 0.65, pr.z + (k % 2 ? 2 : -1.5));
            this.root.add(d);
          }
        }
        if (pr.type === 'benches') {
          for (const [dx, dz, ry] of [[0, -12, 0], [0, 12, Math.PI], [-12, 0, Math.PI / 2], [12, 0, -Math.PI / 2]]) {
            const bench = makeBench();
            bench.position.set(pr.x + dx + 3, 0.12, pr.z + dz);
            bench.rotation.y = ry;
            this.root.add(bench);
          }
        }
        if (pr.type === 'policecars') {
          for (let k = 0; k < 3; k++) {
            const c = makeCar(null, true);
            c.position.set(pr.x, 0.12, pr.z - 8 + k * 6);
            c.rotation.y = Math.PI / 2;
            this.root.add(c);
          }
        }
        if (pr.type === 'crates') {
          for (let k = 0; k < 6; k++) {
            const c = makeCrate(this.rng.float(1, 1.8));
            c.position.set(pr.x + (k % 3) * 2.2, 0.12, pr.z + Math.floor(k / 3) * 2.2);
            c.rotation.y = this.rng.float(-0.3, 0.3);
            this.root.add(c);
          }
        }
      }
    }
  }

  buildOutskirts() {
    const r = new Rng(this.city.seed ^ 0x1234);
    // boundary fence
    const W = HALF + CITY.margin - 4;
    const b = new Batcher();
    for (let s = -W; s <= W; s += 3) {
      for (const [x, z] of [[s, -W], [s, W], [-W, s], [W, s]]) b.boxB(x, 0, z, 0.25, 1.3, 0.25, '#8d5524');
    }
    for (const sgn of [-1, 1]) {
      b.box(0, 0.6, sgn * W, W * 2, 0.15, 0.12, '#a47148');
      b.box(0, 1.1, sgn * W, W * 2, 0.15, 0.12, '#a47148');
      b.box(sgn * W, 0.6, 0, 0.12, 0.15, W * 2, '#a47148');
      b.box(sgn * W, 1.1, 0, 0.12, 0.15, W * 2, '#a47148');
    }
    // distant hills
    const hillC = ['#6a994e', '#7cb069', '#588157', '#8fb174'];
    const cone = new THREE.ConeGeometry(1, 1, 7).toNonIndexed();
    const hm = new THREE.Matrix4();
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2 + r.float(-0.05, 0.05);
      const d = r.float(620, 820), s = r.float(70, 160), h = r.float(40, 110);
      hm.compose(new THREE.Vector3(Math.cos(a) * d, h / 2 - 2, Math.sin(a) * d), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r.float(0, 3), 0)), new THREE.Vector3(s, h, s));
      b.addGeometry(cone, hm, r.pick(hillC));
    }
    this.root.add(b.build(VERTEX_TOON));
    // pine ring between the fence and the hills
    const pt = new Instancer(new THREE.CylinderGeometry(0.2, 0.3, 1.6, 6).translate(0, 0.8, 0), toon('#5e3b22'));
    const p1 = new Instancer(new THREE.ConeGeometry(1.6, 2.6, 7).translate(0, 2.4, 0), toon('#ffffff'), { colors: true });
    const p2 = new Instancer(new THREE.ConeGeometry(1.15, 2.1, 7).translate(0, 3.6, 0), toon('#ffffff'), { colors: true });
    const pc = ['#2d6a4f', '#40916c', '#1b4332', '#52796f'];
    const roads = roadLines();
    for (let k = 0; k < 1400; k++) {
      const x = r.float(-560, 560), z = r.float(-560, 560);
      const m = Math.max(Math.abs(x), Math.abs(z));
      if (m < W + 4) continue;
      if (roads.some((rr) => Math.abs(x - rr) < 9 || Math.abs(z - rr) < 9)) continue;
      const s = r.float(1.2, 2.6), c = r.pick(pc), ry = r.float(0, 6);
      pt.add(x, 0, z, ry, s); p1.add(x, 0, z, ry, s, s, s, c); p2.add(x, 0, z, ry, s, s, s, c);
    }
    this.root.add(pt.build({ cast: false }), p1.build({ cast: false }), p2.build({ cast: false }));
  }

  // ------------------------------------------------------------------ the tuning garage (limiter unlock)
  buildGarage() {
    const g = this.city.garage;
    if (!g) return;
    const z = g.block.z0 + 2.6;
    const b = new Batcher();
    for (const dx of [-3.2, 3.2]) b.box(g.x + dx, 2.4, z, 0.25, 4.8, 0.25, '#2b2d42');
    b.box(g.x, 4.6, z + 0.12, 7.2, 1.7, 0.2, '#1b1530');
    // tyre stacks and an oil drum by the sign
    for (const [dx, n] of [[-4.6, 3], [4.8, 2]]) for (let i = 0; i < n; i++) b.box(g.x + dx, 0.32 + i * 0.36, z + 0.8, 0.95, 0.34, 0.95, '#1c1c1f');
    b.box(g.x + 3.6, 0.6, z + 1.2, 0.8, 1.2, 0.8, '#c1121f');
    this.root.add(b.build(VERTEX_TOON));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.4), new THREE.MeshBasicMaterial({ map: textTexture([t('city.garage')], { w: 768, h: 160, bg: '#ff9f1c', fg: '#1b1530', border: '#1b1530' }), toneMapped: false }));
    sign.position.set(g.x, 4.6, z - 0.0);
    sign.rotation.y = Math.PI;
    this.root.add(sign);
    // a glowing ring on the ground: park here
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.2, 40), glow('#ff9f1c', 1.2));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(g.x, 0.16, g.z - 1.5);
    this.root.add(ring);
  }

  // ------------------------------------------------------------------ business plots
  /** Rebuilds a plot only when what it shows has changed. biz = public business state or null. */
  setPlot(index, biz) {
    const plot = this.city.plots[index];
    const sig = biz ? JSON.stringify([biz.type, biz.level, [...(biz.decor || [])].sort(), biz.cashier, biz.guard, biz.alarm, biz.ownerName, biz.floors, biz.courier, biz.courierOut, biz.branchOf, biz.luxury, getLanguage()]) : `empty|${getLanguage()}`;
    const cur = this.plotGroups.get(index);
    if (cur && cur.sig === sig) { cur.biz = biz; return cur; }
    if (cur) this.disposeGroup(cur.group);
    let group;
    if (biz) {
      group = buildBusiness({
        type: biz.type, level: biz.level, decor: biz.decor, cashier: biz.cashier, guard: biz.guard, alarm: biz.alarm,
        floors: biz.floors || 1, courier: biz.courier, courierOut: biz.courierOut, luxury: biz.luxury,
        signLines: [t(`biz.${biz.type}`).toUpperCase(), t(biz.branchOf ? 'city.branch' : 'city.owner', { n: biz.ownerName })],
      });
    } else group = buildVacant(t('city.forRent'));
    group.position.set(plot.x, 0, plot.z);
    group.rotation.y = plot.rot;
    this.root.add(group);
    const entry = { group, sig, biz };
    this.plotGroups.set(index, entry);
    return entry;
  }

  disposeGroup(g) {
    g.removeFromParent();
    g.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry?.userData.owned) o.geometry.dispose();
      const mat = o.material;
      if (mat?.userData.owned) { mat.map?.dispose(); mat.dispose(); }
      else if (mat?.map?.isCanvasTexture) { mat.map.dispose(); mat.dispose(); }
    });
    for (const s of g.userData.staff || []) s.dispose();
  }

  /** Updates every plot from the public state. */
  syncBusinesses(bizList) {
    const byPlot = new Map(bizList.map((b) => [b.plot, b]));
    for (const p of this.city.plots) this.setPlot(p.index, byPlot.get(p.index) || null);
  }

  plotEntry(index) { return this.plotGroups.get(index); }

  setMyBusiness(plotIndex) {
    if (plotIndex == null) { this.myBeacon.visible = false; return; }
    const p = this.city.plots[plotIndex];
    const [x, z] = plotToWorld(p, ...BIZ.lotFront);
    this.myBeacon.position.set(x, 0.12, z);
    this.myBeacon.visible = true;
  }

  setDrop(drop) {
    if (!drop) { this.dropBeacon.visible = false; return; }
    this.dropBeacon.position.set(drop.x, 0.12, drop.z);
    this.dropBeacon.visible = true;
  }

  // ------------------------------------------------------------------ traffic
  buildTraffic() {
    const lines = roadLines();
    this.lines = lines;
    this.cars = [];
    const r = new Rng(this.city.seed ^ 0xca75);
    for (let k = 0; k < 34; k++) {
      const axis = r.chance(0.5) ? 'x' : 'z';
      const line = r.int(0, lines.length - 1);
      const dir = r.chance(0.5) ? 1 : -1;
      const car = makeCar(null);
      const lane = lines[line] + dir * (axis === 'x' ? 3 : -3);
      const c = { mesh: car, axis, dir, lane, s: r.float(-ROAD_EXTEND, ROAD_EXTEND), v: 0, vmax: r.float(8, 12), honkT: 0 };
      car.rotation.y = axis === 'x' ? (dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (dir > 0 ? 0 : Math.PI);
      this.root.add(car);
      this.cars.push(c);
    }
    this.cross = new Map(); // intersection key -> car holding it
  }

  carPos(c) { return c.axis === 'x' ? [c.s, c.lane] : [c.lane, c.s]; }

  updateTraffic(dt, player) {
    const hr = CITY.road / 2 + 0.5;
    for (const c of this.cars) {
      let target = c.vmax;
      const [cx, cz] = this.carPos(c);
      // keep distance from the car ahead in the same lane
      for (const o of this.cars) {
        if (o === c || o.axis !== c.axis || o.lane !== c.lane) continue;
        const ahead = (o.s - c.s) * c.dir;
        if (ahead > 0 && ahead < 9) target = Math.min(target, Math.max(0, (ahead - 6) * 2));
      }
      // stop for the player
      if (player) {
        const along = ((c.axis === 'x' ? player.x : player.z) - c.s) * c.dir;
        const side = Math.abs((c.axis === 'x' ? player.z : player.x) - c.lane);
        if (along > -1 && along < 8 && side < 1.8 && player.y < 2) {
          target = 0;
          c.honkT -= dt;
          if (c.honkT <= 0 && this.onHonk && Math.hypot(player.x - cx, player.z - cz) < 12) { c.honkT = 4; this.onHonk(); }
        }
      }
      // intersections: one axis at a time
      const s = c.s, ahead = c.dir;
      let blocked = false;
      for (const L of this.lines) {
        const entry = L - ahead * hr;
        const dEntry = (entry - s) * ahead;
        const inside = Math.abs(s - L) < hr;
        const ik = this.crossKey(c, L);
        if (inside) { if (!this.cross.has(ik) || this.cross.get(ik).until < this.time) this.cross.set(ik, { car: c, until: this.time + 0.5 }); else if (this.cross.get(ik).car === c) this.cross.get(ik).until = this.time + 0.5; }
        else if (dEntry > 0 && dEntry < 5) {
          const hold = this.cross.get(ik);
          if (hold && hold.car !== c && hold.car.axis !== c.axis && hold.until >= this.time) blocked = true;
        }
      }
      if (blocked) target = 0;
      c.v += Math.sign(target - c.v) * Math.min(Math.abs(target - c.v), (target < c.v ? 14 : 5) * dt);
      c.s += c.v * c.dir * dt;
      if (c.s * c.dir > ROAD_EXTEND) c.s = -c.dir * ROAD_EXTEND;
      const [x, z] = this.carPos(c);
      c.mesh.position.set(x, 0, z);
    }
  }

  crossKey(c, L) {
    // which intersection: the crossing road line L and the road line the car drives on
    const roadOfLane = this.lines.reduce((best, r) => (Math.abs(r - c.lane) < Math.abs(best - c.lane) ? r : best), this.lines[0]);
    return c.axis === 'x' ? `${L},${roadOfLane}` : `${roadOfLane},${L}`;
  }

  /** Car boxes near a point, used by the local player's collisions. */
  carColliders(x, z, r = 8) {
    const out = [];
    for (const c of this.cars) {
      const [cx, cz] = this.carPos(c);
      if (Math.abs(cx - x) > r || Math.abs(cz - z) > r) continue;
      const hw = c.axis === 'x' ? 2.1 : 0.95, hd = c.axis === 'x' ? 0.95 : 2.1;
      out.push({ x0: cx - hw, z0: cz - hd, x1: cx + hw, z1: cz + hd, h: 1.7 });
    }
    return out;
  }

  // ------------------------------------------------------------------ per frame
  update(dt, { dark = 0, player = null, insidePlot = null, beacons = true } = {}) {
    this.time += dt;
    this.updateTraffic(dt, player);
    windowMat.emissiveIntensity = dark * 0.9;
    bulbMat.emissiveIntensity = 0.2 + dark * 2.2;
    if (this.policeLights) {
      const on = Math.sin(this.time * 8) > 0;
      this.policeLights[0].material.emissiveIntensity = on ? 2 : 0.2;
      this.policeLights[1].material.emissiveIntensity = on ? 0.2 : 2;
    }
    for (const bcn of [this.myBeacon, this.dropBeacon]) {
      if (!bcn.visible) continue;
      bcn.userData.ring.scale.setScalar(1 + Math.sin(this.time * 3) * 0.15);
      bcn.rotation.y += dt;
      // a guide from afar; it fades away when you get close so it never fills the screen
      const d = player ? Math.hypot(player.x - bcn.position.x, player.z - bcn.position.z) : 999;
      const k = Math.min(1, Math.max(0, (d - 14) / 16));
      bcn.userData.beam.material.opacity = 0.28 * k;
      bcn.userData.beam.visible = beacons && k > 0.01;
      bcn.userData.ring.visible = beacons && d > 9;
    }
    if (insidePlot != null) {
      const p = this.city.plots[insidePlot];
      const [lx, lz] = plotToWorld(p, 0, -2.8);
      this.innerLight.position.set(lx, BIZ.wallH - 1.7, lz);
      this.innerLight.intensity = 4.5;
    } else this.innerLight.intensity = 0;
    for (const [idx, e] of this.plotGroups) {
      const g = e.group;
      for (const s of g.userData.staff || []) s.update(dt, 0);
      if (g.userData.alarmLight && e.biz) {
        const ringing = e.biz.robbing;
        g.userData.alarmLight.material.emissiveIntensity = ringing ? (Math.sin(this.time * 14) > 0 ? 3 : 0.2) : 0.4;
      }
      void idx; // roofs stay on: inside you see the ceiling
    }
  }
}
