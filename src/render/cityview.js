// The city: roads, sidewalks, buildings, parks, props, business plots, outskirts and cosmetic traffic.
import * as THREE from 'three';
import { CITY, PITCH, HALF, LOT, roadLines, plotToWorld, BIZ, buildingFace } from '../sim/citygen.js';
import { toon, glow, VERTEX_TOON, FACADE, SURF, patchLitWindows, patchFacade, textTexture, basic } from './materials.js';
import { makeCar, makeFountain, makeBench, makeCrate, makeBeacon } from './props.js';
import { buildBusiness, buildVacant, mix } from './buildings.js';
import { Batcher, Instancer } from './batch.js';
import { makeHills, broadleafCrown, pineCrown, trunkGeometry, foliageMaterial } from './nature.js';
import { Rng } from '../util.js';
import { t, getLanguage } from '../i18n.js';

const ROAD_EXTEND = 480; // roads leave town into the countryside
// real-world albedos: concrete and stone around 0.3, asphalt under 0.1, grass a dull green
const SIDEWALK = '#a29d94';
const ASPHALT = '#434447';
const GRASS = '#5e7a3a';
const INNER = {
  residential: '#617d3e', downtown: '#9c978e', commercial: '#a19b91', shops: '#a19b91', industrial: '#85827b',
  police: '#9b968e', park: '#5b7838', plaza: '#b3a78c',
};
const GRASSY = new Set(['residential', 'park']);

// glass: dark, slightly blue, reflecting the sky; each pane its own shade, some with curtains behind
const windowMat = patchLitWindows(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.3, envMapIntensity: 1.4, emissive: '#ffd49a', emissiveIntensity: 0 }));
const GLASS = ['#2f4452', '#364d5c', '#2a3c48', '#3f5664', '#33434d'];
const TOWER_GLASS = ['#2c4656', '#2f4d55', '#36485a', '#283b47', '#3a4f58'];
const BRICK_WALLS = new Set(['#9a5843', '#8b4c39', '#a8674c']);
const SLATE_ROOFS = new Set(['#4b5056', '#3f4348']);
const SHUTTERS = ['#3e5c45', '#5a4030', '#2f4a3a', '#5d6b73', '#e6e0d2', '#6b3a2e'];
const DOORS = ['#5e4330', '#2e4038', '#5a2424', '#33363a', '#6e5a43'];
const markMat = patchFacade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
const bulbMat = new THREE.MeshStandardMaterial({ color: '#fff3b0', roughness: 0.4, emissive: '#ffd98a', emissiveIntensity: 0.2 });

export class CityView {
  constructor(city, { onHonk, lampLights = 6 } = {}) {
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
    // the street lamps nearest to the camera really light the street at dusk (a fixed pool of lights, moved
    // from lamp to lamp, so the number of lights never changes and no shader is rebuilt)
    this.lampPool = [];
    for (let i = 0; i < lampLights; i++) {
      const l = new THREE.PointLight('#ffc98a', 0, 22, 2);
      l.position.set(0, -50, 0);
      this.root.add(l);
      this.lampPool.push(l);
    }
    this.lampAt = new THREE.Vector3(1e9, 0, 0);
    this.lampNear = [];
  }

  /** Moves the pool of lamp lights to the lamps nearest to `focus`; they fade with distance so none pops. */
  placeLamps(focus, dark) {
    if (!this.lampPool.length) return;
    if (dark <= 0.01) { for (const l of this.lampPool) l.intensity = 0; return; }
    if (this.lampAt.distanceToSquared(focus) > 4) {
      this.lampAt.copy(focus);
      const fx = focus.x, fz = focus.z;
      this.lampNear = this.lampSpots
        .map(([x, z, ry]) => ({ x: x + Math.sin(ry) * 0.9, z: z + Math.cos(ry) * 0.9, d: Math.hypot(x - fx, z - fz) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, this.lampPool.length);
    }
    const n = this.lampPool.length;
    this.lampPool.forEach((l, i) => {
      const s = this.lampNear[i];
      if (!s) { l.intensity = 0; return; }
      l.position.set(s.x, 4.0, s.z);
      // the farthest of the pool fades out, so moving the pool to other lamps is never seen
      const d = Math.hypot(s.x - focus.x, s.z - focus.z);
      const edge = this.lampNear[n - 1] ? this.lampNear[n - 1].d : 40;
      l.intensity = 22 * dark * (1 - Math.min(1, Math.max(0, (d - edge * 0.7) / (edge * 0.3 + 1e-3))));
    });
  }

  // ------------------------------------------------------------------ static world
  buildGround() {
    const b = new Batcher();
    // meadow all round the town (never under it: two big surfaces close together flicker on some GPUs),
    // the asphalt of the town, and the roads that leave it, a little above the meadow
    const E = 1500, mid = (E + HALF) / 2, wide = E - HALF;
    b.tag(SURF.grass);
    for (const sg of [-1, 1]) {
      b.quad(0, -0.1, sg * mid, E * 2, wide, GRASS);
      b.quad(sg * mid, -0.1, 0, wide, HALF * 2, GRASS);
    }
    b.tag(SURF.asphalt).quad(0, -0.005, 0, HALF * 2, HALF * 2, ASPHALT);
    for (const r of roadLines()) {
      for (const s of [-1, 1]) {
        b.quad(r, 0.0, s * (HALF + (ROAD_EXTEND - HALF) / 2), CITY.road, ROAD_EXTEND - HALF, ASPHALT);
        b.quad(s * (HALF + (ROAD_EXTEND - HALF) / 2), 0.0, r, ROAD_EXTEND - HALF, CITY.road, ASPHALT);
      }
    }
    const m = b.build(FACADE, { cast: false });
    this.root.add(m);
  }

  buildMarkings() {
    const b = new Batcher().tag(SURF.paint);
    const lines = roadLines();
    const hr = CITY.road / 2;
    const nearCross = (v) => lines.some((r) => Math.abs(v - r) < hr + 1.5);
    for (const r of lines) {
      for (let s = -ROAD_EXTEND; s < ROAD_EXTEND; s += 5) {
        const c = s + 1.25;
        if (Math.abs(c) < HALF && nearCross(c)) continue;
        b.quad(c, 0.012, r, 2.5, 0.22, '#d9d6c8');
        b.quad(r, 0.012, c, 0.22, 2.5, '#d9d6c8');
      }
    }
    // zebra crossings on every side of every intersection
    for (const rx of lines) for (const rz of lines) {
      for (let k = -4; k <= 4; k++) {
        const o = k * 1.25;
        b.quad(rx + o, 0.014, rz - hr - 1.4, 0.65, 2.4, '#dedbd0');
        b.quad(rx + o, 0.014, rz + hr + 1.4, 0.65, 2.4, '#dedbd0');
        b.quad(rx - hr - 1.4, 0.014, rz + o, 2.4, 0.65, '#dedbd0');
        b.quad(rx + hr + 1.4, 0.014, rz + o, 2.4, 0.65, '#dedbd0');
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
      solid.tag(SURF.paving).aabb(blk.x0, 0, blk.z0, blk.x1, 0.12, blk.z1, SIDEWALK);
      solid.tag(GRASSY.has(blk.kind) ? SURF.grass : SURF.paving).aabb(blk.x0 + sw, 0.12, blk.z0 + sw, blk.x1 - sw, 0.135, blk.z1 - sw, INNER[blk.kind] || INNER.residential);
      solid.tag(SURF.stone);
      for (const [x0, z0, x1, z1] of [[blk.x0, blk.z0, blk.x1, blk.z0 + 0.25], [blk.x0, blk.z1 - 0.25, blk.x1, blk.z1], [blk.x0, blk.z0, blk.x0 + 0.25, blk.z1], [blk.x1 - 0.25, blk.z0, blk.x1, blk.z1]]) {
        solid.aabb(x0, 0, z0, x1, 0.16, z1, '#8d8880');
      }
      solid.tag(0);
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
          if ((a + c) % 2) solid.tag(SURF.paving).aabb(blk.x0 + sw + a * 8.33, 0.135, blk.z0 + sw + c * 8.33, blk.x0 + sw + (a + 1) * 8.33, 0.14, blk.z0 + sw + (c + 1) * 8.33, '#c2b393');
        }
        solid.tag(0);
      }
      if (blk.kind === 'park') {
        // paths
        const mx = (blk.x0 + blk.x1) / 2, mz = (blk.z0 + blk.z1) / 2;
        solid.tag(SURF.concrete).aabb(blk.x0 + sw, 0.135, mz - 1.5, blk.x1 - sw, 0.14, mz + 1.5, '#c9bb9c');
        solid.aabb(mx - 1.5, 0.135, blk.z0 + sw, mx + 1.5, 0.14, blk.z1 - sw, '#c9bb9c');
        solid.tag(0);
      }
      for (const bd of blk.buildings) this.buildBuilding(solid, win, blk, bd, r);
    }
    for (const { solid, win } of chunks.values()) {
      this.root.add(solid.build(FACADE));
      if (win.count) this.root.add(win.build(windowMat, { cast: false }));
    }
  }

  buildBuilding(b, w, blk, bd, r) {
    const { x0, z0, x1, z1, h } = bd;
    const color = mix(bd.color, '#6f6a62', 0.16);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, W = x1 - x0, D = z1 - z0;
    const y0 = 0.12;
    const brick = BRICK_WALLS.has(bd.color);
    const wallSurf = brick ? SURF.brick : SURF.plaster;
    const trim = '#e7e1d4', metal = '#3a3f44';
    // which side faces the closest street (the same rule places the doors for the house break-ins)
    const face = buildingFace(blk, bd);
    // one pane of glass; every pane gets its own seed so only some light up at night
    const pane = (x, y, z, sx, sy, sz, tone) => { w.tag(r.int(1, 255)); w.box(x, y, z, sx, sy, sz, tone); };
    const glassTone = (curtains = false) => (curtains && r.chance(0.3) ? mix(r.pick(GLASS), '#d9d0be', r.float(0.35, 0.55)) : r.pick(GLASS));
    const winRow = (yy, hh, inset = 0.06, every = 3.2, pw = 1.6) => {
      // windows on all four facades
      for (let x = x0 + every / 2; x < x1 - 0.8; x += every) {
        pane(x, yy, z0 - inset, pw, hh, 0.1, glassTone());
        pane(x, yy, z1 + inset, pw, hh, 0.1, glassTone());
      }
      for (let z = z0 + every / 2; z < z1 - 0.8; z += every) {
        pane(x0 - inset, yy, z, 0.1, hh, pw, glassTone());
        pane(x1 + inset, yy, z, 0.1, hh, pw, glassTone());
      }
    };
    // a framed window on a facade: frame, glazing bar, sill (solid), glass (lit at night), optional shutters
    const framed = (fx, fy, fz, axis, pw, ph, out, frame = trim, shutter = null, curtains = true) => {
      const along = axis === 'x';
      const X = (a, o) => fx + (along ? a : out * o), Z = (a, o) => fz + (along ? out * o : a);
      const S = (sa, sy, so) => (along ? [sa, sy, so] : [so, sy, sa]);
      b.tag(0);
      b.box(fx, fy, fz, ...S(pw + 0.26, ph + 0.26, 0.08), frame);
      pane(X(0, 0.05), fy, Z(0, 0.05), ...S(pw, ph, 0.06), glassTone(curtains));
      b.box(X(0, 0.07), fy, Z(0, 0.07), ...S(0.06, ph, 0.05), frame);
      b.box(X(0, 0.07), fy + ph * 0.18, Z(0, 0.07), ...S(pw, 0.05, 0.05), frame);
      b.box(X(0, 0.12), fy - ph / 2 - 0.13, Z(0, 0.12), ...S(pw + 0.42, 0.09, 0.26), '#cfc8ba');
      if (shutter) for (const sd of [-1, 1]) {
        const o = (pw / 2 + 0.36) * sd;
        b.box(X(o, 0.05), fy, Z(o, 0.05), ...S(0.62 * pw / 1.3, ph + 0.12, 0.05), shutter);
        for (let k = -2; k <= 2; k++) b.box(X(o, 0.085), fy + k * ph * 0.2, Z(o, 0.085), ...S(0.6 * pw / 1.3, 0.025, 0.02), mix(shutter, '#000000', 0.25));
      }
    };
    // a downpipe from the gutter to the pavement
    const pipe = (px, pz) => { b.tag(0); b.box(px, y0 + h / 2, pz, 0.09, h, 0.09, '#6b6863'); };
    // facade helpers: face -> [outward sign, axis, fixed coordinate, from, to]
    const faces = { n: [-1, 'x', z0, x0, x1], s: [1, 'x', z1, x0, x1], w: [-1, 'z', x0, z0, z1], e: [1, 'z', x1, z0, z1] };
    if (bd.tower) {
      const trimC = mix(color, '#ffffff', 0.25), deep = mix(color, '#2b2b2b', 0.45);
      const tint = r.pick(TOWER_GLASS);
      const floorH = 3.6, top = h - (h > 30 ? 4 : 0);
      b.tag(SURF.concrete).aabb(x0, y0, z0, x1, y0 + top, z1, color);
      // podium in dark stone with a glass lobby on the street side
      b.tag(SURF.stone).aabb(x0 - 0.2, y0, z0 - 0.2, x1 + 0.2, y0 + 4.2, z1 + 0.2, deep);
      b.tag(SURF.concrete).aabb(x0 - 0.35, y0 + 4.2, z0 - 0.35, x1 + 0.35, y0 + 4.5, z1 + 0.35, trimC);
      // curtain wall: a glass band per floor (lit per floor at night), slab lines and aluminium mullions
      for (let y = 5.4; y < top - 1.5; y += floorH) {
        const g = mix(tint, r.chance(0.5) ? '#000000' : '#8fa3b0', r.float(0, 0.12));
        w.tag(r.int(1, 255));
        w.box(cx, y0 + y + 0.9, z0 - 0.06, W - 0.6, 2.2, 0.1, g);
        w.box(cx, y0 + y + 0.9, z1 + 0.06, W - 0.6, 2.2, 0.1, g);
        w.box(x0 - 0.06, y0 + y + 0.9, cz, 0.1, 2.2, D - 0.6, g);
        w.box(x1 + 0.06, y0 + y + 0.9, cz, 0.1, 2.2, D - 0.6, g);
        b.tag(SURF.concrete).aabb(x0 - 0.16, y0 + y - 0.35, z0 - 0.16, x1 + 0.16, y0 + y - 0.05, z1 + 0.16, trimC);
      }
      b.tag(0);
      const mull = 1.6, mh = top - 5, mc = '#5d636a';
      for (let x = x0 + mull; x < x1 - 0.5; x += mull) {
        b.box(x, y0 + 4.5 + mh / 2, z0 - 0.1, 0.09, mh, 0.14, mc);
        b.box(x, y0 + 4.5 + mh / 2, z1 + 0.1, 0.09, mh, 0.14, mc);
      }
      for (let z = z0 + mull; z < z1 - 0.5; z += mull) {
        b.box(x0 - 0.1, y0 + 4.5 + mh / 2, z, 0.14, mh, 0.09, mc);
        b.box(x1 + 0.1, y0 + 4.5 + mh / 2, z, 0.14, mh, 0.09, mc);
      }
      // corner pilasters
      b.tag(SURF.concrete);
      for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b.box(px, y0 + top / 2, pz, 0.7, top, 0.7, trimC);
      // crown: a setback on the tallest towers, then a parapet
      if (top < h) {
        b.aabb(x0 + 2, y0 + top, z0 + 2, x1 - 2, y0 + h, z1 - 2, mix(color, '#ffffff', 0.1));
        b.aabb(x0 - 0.2, y0 + top, z0 - 0.2, x1 + 0.2, y0 + top + 0.5, z1 + 0.2, trimC);
        for (let y = top + 1; y < h - 0.8; y += 1.6) pane(cx, y0 + y, z0 + 1.94, W - 5, 0.9, 0.1, tint);
      }
      const inset = top < h ? 1.7 : -0.3;
      b.aabb(x0 + inset, y0 + h, z0 + inset, x1 - inset, y0 + h + 0.7, z1 - inset, deep);
      b.aabb(x0 + inset + 0.3, y0 + h + 0.7, z0 + inset + 0.3, x1 - inset - 0.3, y0 + h + 0.72, z1 - inset - 0.3, '#8a857c');
      // roof gear: air handlers, a water tank, a mast
      b.tag(SURF.metal);
      if (r.chance(0.7)) b.boxB(cx + r.float(-W / 5, W / 5), y0 + h + 0.7, cz + r.float(-D / 5, D / 5), 3, 1.6, 2.4, '#b9bcbe');
      if (r.chance(0.5)) { b.boxB(cx - W / 5, y0 + h + 0.7, cz + D / 6, 2.2, 2.6, 2.2, '#77716a'); b.tag(0).boxB(cx - W / 5, y0 + h + 3.3, cz + D / 6, 2.5, 0.3, 2.5, '#4f4b46'); }
      b.tag(0);
      if (r.chance(0.5)) b.boxB(cx + W / 6, y0 + h + 0.7, cz - D / 6, 0.2, r.float(5, 10), 0.2, '#9aa0a6');
      // entrance with a canopy
      const [sg, ax, fixed] = faces[face];
      const lobby = mix(tint, '#c8c0ad', 0.3);
      if (ax === 'x') {
        pane(cx, y0 + 2.0, fixed + sg * 0.25, W * 0.55, 3.0, 0.1, lobby);
        b.box(cx, y0 + 3.7, fixed + sg * 1.3, 6, 0.2, 2.6, '#33373b');
      } else {
        pane(fixed + sg * 0.25, y0 + 2.0, cz, 0.1, 3.0, D * 0.55, lobby);
        b.box(fixed + sg * 1.3, y0 + 3.7, cz, 2.6, 0.2, 6, '#33373b');
      }
      this.doorOn(b, face, x0 - 0.2, z0 - 0.2, x1 + 0.2, z1 + 0.2, y0, 2.8, 2.6, '#22313f');
    } else if (bd.roof) {
      // a house: stone plinth, render or brick walls, a real roof (gable or hip), framed windows (shutters on
      // some), a porch over the door, chimney, downpipes and a balcony on two-storey ones
      b.tag(wallSurf).aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.tag(SURF.stone).aabb(x0 - 0.08, y0, z0 - 0.08, x1 + 0.08, y0 + 0.6, z1 + 0.08, '#8f897e');
      b.tag(0).aabb(x0 - 0.1, y0 + h - 0.22, z0 - 0.1, x1 + 0.1, y0 + h, z1 + 0.1, trim);
      const alongX = W >= D, hs = Math.min(W, D) / 2;
      const hip = r.chance(0.45);
      const slate = SLATE_ROOFS.has(bd.roof);
      const rise = hs * (hip ? r.float(0.45, 0.55) : r.float(0.5, 0.68));
      b.roof(hip ? 'hip' : 'gable', x0, z0, x1, z1, y0 + h, rise, {
        color: bd.roof, wall: color, alongX, roofSurf: slate ? SURF.slate : SURF.tile, wallSurf, trim: '#5a4a3e',
      });
      if (r.chance(0.6)) {
        // chimney on one slope, tall enough to clear the ridge line nearby
        const off = hs * 0.45 * (r.chance(0.5) ? 1 : -1), along = (alongX ? W : D) * r.float(-0.25, 0.25);
        const chx = alongX ? cx + along : cx + off, chz = alongX ? cz + off : cz + along;
        const roofAt = y0 + h + 0.16 + rise * (1 - Math.abs(off) / hs);
        b.tag(SURF.brick).boxB(chx, y0 + h, chz, 0.8, roofAt - y0 - h + 1.0, 0.8, '#8a5a44');
        b.tag(0).boxB(chx, roofAt + 1.0, chz, 0.95, 0.12, 0.95, '#6f6a63');
      }
      const shutter = r.chance(0.55) ? r.pick(SHUTTERS) : null;
      const rows = h > 6.6 ? [y0 + 2.3, y0 + 5.0] : [y0 + 2.3];
      const opp = { n: 's', s: 'n', w: 'e', e: 'w' }[face];
      for (const [fk, [sg, ax, fixed, from, to]] of Object.entries(faces)) {
        const len = to - from, n = Math.max(1, Math.floor(len / 3.6));
        for (let k = 0; k < n; k++) {
          const at = from + (len * (k + 0.5)) / n;
          for (const yy of rows) {
            if (fk === face && yy === rows[0] && Math.abs(at - (ax === 'x' ? cx : cz)) < 1.6) continue; // the door goes there
            const sh = fk === face || fk === opp ? shutter : null;
            if (ax === 'x') framed(at, yy, fixed + sg * 0.04, 'x', 1.2, 1.35, sg, trim, sh);
            else framed(fixed + sg * 0.04, yy, at, 'z', 1.2, 1.35, sg, trim, sh);
          }
        }
      }
      // downpipes at the front corners
      const [sg, ax, fixed] = faces[face];
      if (ax === 'x') { pipe(x0 + 0.12, fixed + sg * 0.12); pipe(x1 - 0.12, fixed + sg * 0.12); } else { pipe(fixed + sg * 0.12, z0 + 0.12); pipe(fixed + sg * 0.12, z1 - 0.12); }
      // door with a little porch roof, posts and a stone step
      b.tag(0);
      const porch = mix(bd.roof, '#000000', 0.1);
      if (ax === 'x') {
        b.tag(SURF.stone).box(cx, y0 + 0.1, fixed + sg * 0.6, 2.2, 0.2, 1.2, '#b9b2a6');
        b.tag(0).box(cx, y0 + 2.75, fixed + sg * 0.75, 2.4, 0.14, 1.5, porch);
        for (const sd of [-1, 1]) b.box(cx + sd * 1.05, y0 + 1.35, fixed + sg * 1.35, 0.12, 2.7, 0.12, trim);
      } else {
        b.tag(SURF.stone).box(fixed + sg * 0.6, y0 + 0.1, cz, 1.2, 0.2, 2.2, '#b9b2a6');
        b.tag(0).box(fixed + sg * 0.75, y0 + 2.75, cz, 1.5, 0.14, 2.4, porch);
        for (const sd of [-1, 1]) b.box(fixed + sg * 1.35, y0 + 1.35, cz + sd * 1.05, 0.12, 2.7, 0.12, trim);
      }
      if (h > 6.6) this.balcony(b, ax, sg, fixed, ax === 'x' ? cx : cz, y0 + 3.85, 3.2);
      this.doorOn(b, face, x0, z0, x1, z1, y0, 2.2, 1.1, r.pick(DOORS));
    } else if (bd.shop) {
      // a corner shop: shop front in a dark metal frame, awning, sign board, framed windows upstairs, cornice
      b.tag(wallSurf).aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.tag(0).aabb(x0 - 0.25, y0 + h - 0.1, z0 - 0.25, x1 + 0.25, y0 + h + 0.4, z1 + 0.25, trim);
      b.tag(SURF.stone).aabb(x0 - 0.08, y0, z0 - 0.08, x1 + 0.08, y0 + 0.45, z1 + 0.08, '#8f897e');
      b.tag(0);
      const aw = bd.awning, stripe = '#e8e2d3';
      const [sg, ax, fixed] = faces[face];
      const shopGlass = mix(r.pick(GLASS), '#9c8f74', 0.18);
      if (ax === 'x') {
        const z = fixed + sg * 0.07;
        pane(cx, y0 + 1.75, z, W - 3, 2.3, 0.1, shopGlass);
        b.box(cx, y0 + 1.75, z - sg * 0.02, W - 2.7, 2.6, 0.06, metal);
        for (let k = 1; k < 4; k++) b.box(cx - (W - 3) / 2 + ((W - 3) * k) / 4, y0 + 1.75, z + sg * 0.04, 0.07, 2.3, 0.05, metal);
        for (let k = 0; k < 7; k++) b.box(cx - (W - 1.2) / 2 + ((W - 1.2) * (k + 0.5)) / 7, y0 + 3.35, z + sg * 0.85, (W - 1.2) / 7 - 0.02, 0.06, 1.8, k % 2 ? stripe : aw, 0, sg * 0.32, 0);
        b.box(cx, y0 + 3.06, z + sg * 1.7, W - 1.2, 0.22, 0.04, aw);
        b.box(cx, y0 + 4.2, z + sg * 0.05, W * 0.7, 0.8, 0.12, mix(aw, '#141414', 0.5));
      } else {
        const x = fixed + sg * 0.07;
        pane(x, y0 + 1.75, cz, 0.1, 2.3, D - 3, shopGlass);
        b.box(x - sg * 0.02, y0 + 1.75, cz, 0.06, 2.6, D - 2.7, metal);
        for (let k = 1; k < 4; k++) b.box(x + sg * 0.04, y0 + 1.75, cz - (D - 3) / 2 + ((D - 3) * k) / 4, 0.05, 2.3, 0.07, metal);
        for (let k = 0; k < 7; k++) b.box(x + sg * 0.85, y0 + 3.35, cz - (D - 1.2) / 2 + ((D - 1.2) * (k + 0.5)) / 7, 1.8, 0.06, (D - 1.2) / 7 - 0.02, k % 2 ? stripe : aw, 0, 0, -sg * 0.32);
        b.box(x + sg * 1.7, y0 + 3.06, cz, 0.04, 0.22, D - 1.2, aw);
        b.box(x + sg * 0.05, y0 + 4.2, cz, 0.12, 0.8, D * 0.7, mix(aw, '#141414', 0.5));
      }
      // windows on every side: upstairs rows on all four, and on the side walls downstairs as well
      const upper = [];
      for (let y = y0 + 5.6; y < y0 + h - 1.3; y += 2.9) upper.push(y);
      for (const [fk, [fsg, fax, ffixed, from, to]] of Object.entries(faces)) {
        const len = to - from, n = Math.max(2, Math.floor(len / 3.4));
        const rowsHere = fk === face ? upper : [y0 + 2.2, ...upper];
        for (let k = 0; k < n; k++) {
          const at = from + (len * (k + 0.5)) / n;
          for (const yy of rowsHere) {
            if (fax === 'x') framed(at, yy, ffixed + fsg * 0.04, 'x', 1.2, 1.35, fsg);
            else framed(ffixed + fsg * 0.04, yy, at, 'z', 1.2, 1.35, fsg);
          }
        }
      }
      // corner pilasters, a string course between the floors, downpipes
      b.tag(wallSurf);
      for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b.box(px, y0 + h / 2, pz, 0.5, h, 0.5, mix(color, '#ffffff', 0.12));
      b.tag(0);
      if (h > 6.2) b.aabb(x0 - 0.1, y0 + 4.55, z0 - 0.1, x1 + 0.1, y0 + 4.75, z1 + 0.1, trim);
      pipe(x0 + 0.32, z0 - 0.12); pipe(x1 + 0.12, z1 - 0.32);
      // roof gear: an air handler, vents, sometimes a stair hut
      b.tag(SURF.metal);
      b.boxB(cx + r.float(-W / 5, W / 5), y0 + h + 0.4, cz + r.float(-D / 5, D / 5), 1.8, 1.0, 1.3, '#a7aaab');
      b.tag(0);
      for (let k = 0; k < 2; k++) b.boxB(cx + r.float(-W / 3, W / 3), y0 + h + 0.4, cz + r.float(-D / 3, D / 3), 0.25, 0.7, 0.25, '#6d6f70');
      if (r.chance(0.4)) b.tag(wallSurf).boxB(x0 + 2.2, y0 + h + 0.4, z0 + 2.0, 2.6, 2.3, 2.4, mix(color, '#000000', 0.08));
      b.tag(0);
    } else if (bd.warehouse) {
      // ribbed metal cladding on a concrete base, a shallow metal roof, a roller door and a strip of high windows
      b.tag(SURF.metal).aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.tag(SURF.concrete).aabb(x0 - 0.06, y0, z0 - 0.06, x1 + 0.06, y0 + 1.2, z1 + 0.06, '#9d988f');
      b.tag(0);
      for (const [px, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b.box(px, y0 + h / 2, pz, 0.3, h, 0.3, mix(color, '#000000', 0.3));
      b.roof('gable', x0, z0, x1, z1, y0 + h, 1.6, {
        color: mix(color, '#5f6468', 0.5), wall: color, alongX: W >= D, eave: 0.35, verge: 0.25, thick: 0.12,
        roofSurf: SURF.metal, wallSurf: SURF.metal, trim: mix(color, '#000000', 0.3),
      });
      b.tag(SURF.metal);
      this.doorOn(b, face, x0, z0, x1, z1, y0, 4.5, 5, '#8d9296');
      b.tag(0);
      winRow(y0 + h - 1.8, 0.8, 0.06, 5, 2.4);
    } else if (bd.police) {
      b.tag(SURF.plaster).aabb(x0, y0, z0, x1, y0 + h, z1, color);
      b.tag(SURF.stone).aabb(x0 - 0.1, y0, z0 - 0.1, x1 + 0.1, y0 + 1.0, z1 + 0.1, '#8f897e');
      b.tag(0);
      b.aabb(x0 - 0.1, y0 + 3.4, z0 - 0.1, x1 + 0.1, y0 + 4.0, z1 + 0.1, '#1f3350');
      b.aabb(x0 - 0.3, y0 + h, z0 - 0.3, x1 + 0.3, y0 + h + 0.6, z1 + 0.3, '#1f3350');
      winRow(y0 + 2, 1.3, 0.06, 3.5, 1.8);
      winRow(y0 + 6.5, 1.3, 0.06, 3.5, 1.8);
      // steps and door facing east
      b.tag(SURF.stone).aabb(x1, y0, cz - 3, x1 + 1.6, y0 + 0.25, cz + 3, '#b9b2a6');
      b.tag(0).aabb(x1 + 0.02, y0, cz - 1.6, x1 + 0.12, y0 + 3, cz + 1.6, '#1d3557');
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.8), new THREE.MeshBasicMaterial({ map: textTexture('POLICE', { w: 512, h: 100, bg: '#1f3350', fg: '#ffffff', border: '#e9ecef' }) }));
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
    b.tag(0);
  }

  /** A small balcony: slab, metal railing with bars, a French window behind it. */
  balcony(b, ax, sg, fixed, at, y, len) {
    const X = (a, o) => (ax === 'x' ? at + a : fixed + sg * o), Z = (a, o) => (ax === 'x' ? fixed + sg * o : at + a);
    const S = (sa, sy, so) => (ax === 'x' ? [sa, sy, so] : [so, sy, sa]);
    b.tag(SURF.stone).box(X(0, 0.6), y, Z(0, 0.6), ...S(len, 0.14, 1.2), '#cfc8ba');
    b.tag(0);
    const rail = '#2d3134';
    b.box(X(0, 1.17), y + 0.98, Z(0, 1.17), ...S(len, 0.05, 0.06), rail);
    for (const sd of [-1, 1]) b.box(X(sd * (len / 2 - 0.03), 0.6), y + 0.98, Z(sd * (len / 2 - 0.03), 0.6), ...S(0.06, 0.05, 1.2), rail);
    for (let k = 0; k <= 14; k++) {
      const a = -len / 2 + 0.05 + ((len - 0.1) * k) / 14;
      b.box(X(a, 1.17), y + 0.53, Z(a, 1.17), ...S(0.025, 0.86, 0.025), rail);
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
    const trunk = new Instancer(trunkGeometry(2.2, 0.2).translate(0, 1.1, 0), toon('#5b4636'));
    const fol = foliageMaterial();
    const crowns = [broadleafCrown(1), broadleafCrown(2), broadleafCrown(3)].map((g) => new Instancer(g, fol, { colors: true }));
    // leaf greens as they really are: dull, a little yellow or blue, never mint
    const greens = ['#4a6b2e', '#557a33', '#3e5f2a', '#62803a', '#4d6a35', '#5a7442'];
    for (const blk of this.city.blocks) {
      for (const [x, z] of blk.trees) {
        const s = r.float(0.85, 1.3), ry = r.float(0, Math.PI * 2);
        const c = blk.kind === 'park' && r.chance(0.12) ? r.pick(['#a8742f', '#9b4f2c', '#b08a3a']) : r.pick(greens);
        trunk.add(x, 0.12, z, ry, s);
        r.pick(crowns).add(x, 0.12 + 1.75 * s, z, ry, s * r.float(0.9, 1.1), s, s * r.float(0.9, 1.1), c);
      }
    }
    this.root.add(trunk.build(), ...crowns.map((c) => c.build()));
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
      for (const [x, z] of [[s, -W], [s, W], [-W, s], [W, s]]) b.boxB(x, -0.1, z, 0.25, 1.4, 0.25, '#6f4a2c');
    }
    for (const sgn of [-1, 1]) {
      b.box(0, 0.6, sgn * W, W * 2, 0.15, 0.12, '#a47148');
      b.box(0, 1.1, sgn * W, W * 2, 0.15, 0.12, '#a47148');
      b.box(sgn * W, 0.6, 0, 0.12, 0.15, W * 2, '#a47148');
      b.box(sgn * W, 1.1, 0, 0.12, 0.15, W * 2, '#a47148');
    }
    this.root.add(b.build(VERTEX_TOON));
    // hills and mountains all round
    this.root.add(makeHills(this.city.seed));
    // a ring of conifers between the fence and the hills
    const pt = new Instancer(trunkGeometry(1.6, 0.22).translate(0, 0.8, 0), toon('#4a3a2e'));
    const pines = [pineCrown(1), pineCrown(2)].map((g) => new Instancer(g, foliageMaterial(), { colors: true }));
    const pc = ['#2f4a2a', '#36522c', '#294226', '#3b4f33'];
    const roads = roadLines();
    for (let k = 0; k < 1400; k++) {
      const x = r.float(-560, 560), z = r.float(-560, 560);
      const m = Math.max(Math.abs(x), Math.abs(z));
      if (m < W + 4) continue;
      if (roads.some((rr) => Math.abs(x - rr) < 9 || Math.abs(z - rr) < 9)) continue;
      const s = r.float(1.2, 2.4), c = r.pick(pc), ry = r.float(0, 6);
      pt.add(x, -0.1, z, ry, s); r.pick(pines).add(x, -0.1, z, ry, s, s * r.float(0.9, 1.25), s, c);
    }
    this.root.add(pt.build({ cast: false }), ...pines.map((p) => p.build({ cast: false })));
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
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 1.4), new THREE.MeshBasicMaterial({ map: textTexture([t('city.garage')], { w: 768, h: 160, bg: '#1d2126', fg: '#f0b43c', border: '#f0b43c' }), toneMapped: false }));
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
    // the new building is in place before the old one goes: a failed clean-up can never leave the lot empty
    if (cur) {
      try { this.disposeGroup(cur.group); } catch (e) { cur.group.removeFromParent(); console.warn('plot clean-up', e); }
    }
    return entry;
  }

  disposeGroup(g) {
    g.removeFromParent();
    // staff are whole characters (several materials per mesh): they free their own things and leave the group
    for (const s of g.userData.staff || []) s.dispose();
    g.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry?.userData.owned) o.geometry.dispose();
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!mat) continue;
        if (mat.userData?.owned) { mat.map?.dispose(); mat.dispose(); }
        else if (mat.map?.isCanvasTexture) { mat.map.dispose(); mat.dispose(); }
      }
    });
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
  update(dt, { dark = 0, player = null, insidePlot = null, beacons = true, focus = null } = {}) {
    this.time += dt;
    this.updateTraffic(dt, player);
    if (focus) this.placeLamps(focus, dark);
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
