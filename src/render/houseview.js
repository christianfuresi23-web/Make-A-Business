// Inside the house of a big job: hall, living room, kitchen, bedroom and the study with the vault.
// Built from sim/houselayout.js (what you see is what you bump into); colours and a few pieces change per house.
import * as THREE from 'three';
import { HOUSE, HOUSE_ROOMS, HOUSE_DOORS, HOUSE_WINDOWS, houseWalls, houseDoorLeaves, houseFurniture, houseOrigin } from '../sim/houselayout.js';
import { Batcher } from './batch.js';
import { SurfaceBatch, woodFloorTex, carpetTex, plasterTex, tileTex, concreteTex } from './textures.js';
import { Rng, clamp } from '../util.js';

const H = HOUSE.wallH;
const V = HOUSE.vault;
const T = HOUSE.wall / 2;

// shared materials (vertex coloured: one draw call per kind of surface)
const WOOD = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
const SOFT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
const METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.85 });
const GLOSS = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.1 });
const GOLD = new THREE.MeshStandardMaterial({ color: '#e2b34a', roughness: 0.22, metalness: 1 });
const STEEL = new THREE.MeshStandardMaterial({ color: '#9aa1a8', roughness: 0.28, metalness: 0.9 });
const LEAF = new THREE.MeshStandardMaterial({ color: '#3f7a45', roughness: 0.75 });

const PALETTES = {
  paint: ['#ebe5da', '#dfe6df', '#e9ddcc', '#dae2ea', '#efe2d8', '#e6e1d3'],
  accent: ['#7d9483', '#b9785b', '#4f6d8a', '#c8a86a', '#8c6f8f', '#5f7f7a'],
  study: ['#2f4a42', '#334457', '#5a3d36', '#3e4a3a'],
  wood: ['#9c6b43', '#b88a5a', '#7a5234', '#c49a6c', '#8b5e3c'],
  sofa: ['#4a5d73', '#7a4b3a', '#5b6b4e', '#8a8f96', '#2f3e46', '#a08a6a'],
  cabinet: ['#f1efe9', '#33495c', '#6b7d6a', '#d9cbb3', '#2e2e30'],
  duvet: ['#e8e4dc', '#c9d6df', '#d8c3a5', '#b9c4b0', '#e5c9c3'],
  carpet: ['#9a8c7c', '#7d8691', '#a3958a', '#8b7f72'],
  curtain: ['#c9b79c', '#9fb1bc', '#b48b7d', '#d6d0c4', '#7e8f7a'],
};

/** A piece of furniture in its own frame: u across its width, v from its back (0) to its front (D). */
function frameOf(f) {
  const face = f.face || 'z+';
  const alongX = face[0] === 'z';
  const W = alongX ? f.x1 - f.x0 : f.z1 - f.z0, D = alongX ? f.z1 - f.z0 : f.x1 - f.x0;
  const toWorld = (u, v) => {
    switch (face) {
      case 'z-': return [f.x1 - u, f.z1 - v];
      case 'x+': return [f.x0 + v, f.z1 - u];
      case 'x-': return [f.x1 - v, f.z0 + u];
      default: return [f.x0 + u, f.z0 + v];
    }
  };
  const aabb = (batch, u0, y0, v0, u1, y1, v1, color) => {
    const [ax, az] = toWorld(u0, v0), [bx, bz] = toWorld(u1, v1);
    batch.aabb(Math.min(ax, bx), y0, Math.min(az, bz), Math.max(ax, bx), y1, Math.max(az, bz), color);
  };
  return { W, D, aabb, toWorld, ry: { 'z+': 0, 'z-': Math.PI, 'x+': Math.PI / 2, 'x-': -Math.PI / 2 }[face] };
}

const shade = (hex, k) => `#${new THREE.Color(hex).offsetHSL(0, 0, k).getHexString()}`;

/** The view through a window: sky, a hedge and the neighbours' trees (brightness follows the time of day). */
function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 256;
  const g = c.getContext('2d');
  const sky = g.createLinearGradient(0, 0, 0, 256);
  sky.addColorStop(0, '#bcd7ee'); sky.addColorStop(0.6, '#e9f1f5'); sky.addColorStop(1, '#dfe8e0');
  g.fillStyle = sky; g.fillRect(0, 0, 128, 256);
  const r = new Rng(5);
  for (let i = 0; i < 40; i++) {
    const x = r.float(-10, 138), y = r.float(150, 230), rad = r.float(14, 34);
    g.fillStyle = r.pick(['#5d8a5a', '#4f7c4f', '#6f9a63', '#46704a']);
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#3f6a42'; g.fillRect(0, 220, 128, 36);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** An abstract canvas for the paintings on the walls (and the one in the vault). */
function paintingTexture(seed) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  const r = new Rng(seed);
  const base = r.pick(['#e9dcc4', '#d6dde0', '#1f2a36', '#efe6d6', '#3b2f2a']);
  g.fillStyle = base; g.fillRect(0, 0, 256, 192);
  const cols = ['#c0502e', '#2f5d7c', '#e2b34a', '#6c8c5a', '#1b1b1b', '#d9a5a0', '#f2f0ea'];
  for (let i = 0; i < 9; i++) {
    g.globalAlpha = r.float(0.55, 0.95);
    g.fillStyle = r.pick(cols);
    if (r.chance(0.5)) { g.beginPath(); g.arc(r.float(0, 256), r.float(0, 192), r.float(10, 70), 0, Math.PI * 2); g.fill(); }
    else g.fillRect(r.float(-20, 230), r.float(-20, 170), r.float(20, 140), r.float(10, 90));
  }
  g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class HouseView {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'house';
    this.root.visible = false;
    this.id = null;
    this.kind = null;
    this.owned = []; // per-house materials and textures to dispose
    this.vaultT = 0;
    this.state = { vaultOpen: false, looted: false, alarm: false, cracking: false };
    this.t = 0;
  }

  /** Builds the inside of house `id` (kind = what is in the vault). The same house is not built twice. */
  show(id, kind = 'vault') {
    if (this.id === id && this.kind === kind) return;
    this.clear();
    this.id = id; this.kind = kind;
    const [ox, oz] = houseOrigin(id);
    this.root.position.set(ox, 0, oz);
    const r = new Rng(id * 7919 + 17);
    this.pal = {
      paint: r.pick(PALETTES.paint), accent: r.pick(PALETTES.accent), study: r.pick(PALETTES.study), wood: r.pick(PALETTES.wood),
      sofa: r.pick(PALETTES.sofa), cabinet: r.pick(PALETTES.cabinet), duvet: r.pick(PALETTES.duvet), carpet: r.pick(PALETTES.carpet),
      curtain: r.pick(PALETTES.curtain), furniture: r.pick(['#6b4a33', '#a37b55', '#3a2d24', '#c8b49a']),
    };
    this.vaultT = this.state.vaultOpen ? 1 : 0;
    this.buildShell();
    this.buildOpenings();
    this.buildFurniture(r);
    this.buildVault(kind, r);
    this.buildDecor();
    this.buildLights();
    this.applyState(true);
    this.fresh = true; // the first state after building snaps (no door swing when you come back in)
  }

  clear() {
    for (const ch of [...this.root.children]) {
      ch.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      ch.removeFromParent();
    }
    for (const o of this.owned) o.dispose();
    this.owned = [];
    this.id = null;
  }

  own(x) { this.owned.push(x); return x; }

  // ------------------------------------------------------------------ floors, walls, ceiling
  buildShell() {
    const P = this.pal;
    const sb = new SurfaceBatch();
    const wood = woodFloorTex(P.wood);
    const floors = {
      wood: [this.own(new THREE.MeshStandardMaterial({ map: wood.map, bumpMap: wood.bump, bumpScale: 0.6, roughness: 0.48 })), 2],
      carpet: [this.own(new THREE.MeshStandardMaterial({ map: carpetTex(P.carpet), roughness: 1 })), 1.5],
      tiles: (() => { const tl = tileTex('#e8e4dc', '#b3ab9f', 4); return [this.own(new THREE.MeshStandardMaterial({ map: tl.map, bumpMap: tl.bump, bumpScale: 0.8, roughness: 0.3 })), 1.2]; })(),
      steel: [this.own(new THREE.MeshStandardMaterial({ map: concreteTex('#7b7d80'), roughness: 0.45 })), 4],
    };
    for (const rm of HOUSE_ROOMS) {
      const [mat, tile] = floors[rm.kind];
      if (rm.id === 'study') {
        // the vault has its own steel floor in the study's corner
        sb.add(mat, rm.x0, -0.2, rm.z0, V.x0, 0, rm.z1, tile);
        sb.add(mat, V.x0, -0.2, V.z1, rm.x1, 0, rm.z1, tile);
      } else sb.add(mat, rm.x0, -0.2, rm.z0, rm.x1, 0, rm.z1, tile);
    }
    const ceiling = this.own(new THREE.MeshStandardMaterial({ map: plasterTex('#f4f2ee'), roughness: 0.95 }));
    const top = new SurfaceBatch();
    top.add(ceiling, HOUSE.minX - 0.2, H, HOUSE.minZ - 0.2, HOUSE.maxX + 0.2, H + 0.2, HOUSE.maxZ + 0.2, 2);
    top.build(this.root, { cast: false });
    // the walls: plain plaster cores, painted on the side of each room
    const core = this.own(new THREE.MeshStandardMaterial({ map: plasterTex('#e9e6e0'), roughness: 0.9 }));
    const paint = {
      hall: P.paint, living: P.paint, bedroom: P.accent, kitchen: '#f2efe8', study: P.study,
    };
    const paintMats = {};
    for (const [k, c] of Object.entries(paint)) paintMats[k] = this.own(new THREE.MeshStandardMaterial({ map: plasterTex(c), roughness: 0.88 }));
    paintMats.vault = this.own(new THREE.MeshStandardMaterial({ map: concreteTex('#8c8e90'), roughness: 0.7 }));
    const trim = new Batcher();
    const roomAt = (x, z) => {
      const inVault = HOUSE_ROOMS.find((q) => q.id === 'vault' && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
      return inVault || HOUSE_ROOMS.find((q) => q.id !== 'vault' && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1);
    };
    const pieces = houseWalls().map((w) => ({ ...w, y0: 0 }));
    for (const d of HOUSE_DOORS) pieces.push({ x0: d.at - T, z0: d.a, x1: d.at + T, z1: d.b, y0: d.arch ? 2.3 : 2.1, h: H });
    pieces.push({ x0: V.a, z0: V.z1 - V.wall / 2, x1: V.b, z1: V.z1 + V.wall / 2, y0: 2.3, h: H, vault: true });
    // a long wall runs past several rooms: cut its faces where the rooms change
    const cutsX = [...new Set(HOUSE_ROOMS.flatMap((q) => [q.x0, q.x1]))];
    const cutsZ = [...new Set(HOUSE_ROOMS.flatMap((q) => [q.z0, q.z1]))];
    const segments = (a, b, cuts) => {
      const xs = [a, ...cuts.filter((c) => c > a + 1e-3 && c < b - 1e-3).sort((p, q) => p - q), b];
      return xs.slice(1).map((x, i) => [xs[i], x]);
    };
    for (const w of pieces) {
      sb.add(core, w.x0, w.y0, w.z0, w.x1, w.h, w.z1, 2);
      const alongX = w.x1 - w.x0 >= w.z1 - w.z0;
      const faces = [];
      if (alongX) for (const [a, b] of segments(w.x0, w.x1, cutsX)) faces.push([(a + b) / 2, w.z0 - 0.3, 'z-', a, b], [(a + b) / 2, w.z1 + 0.3, 'z+', a, b]);
      else for (const [a, b] of segments(w.z0, w.z1, cutsZ)) faces.push([w.x0 - 0.3, (a + b) / 2, 'x-', a, b], [w.x1 + 0.3, (a + b) / 2, 'x+', a, b]);
      for (const [sx, sz, side, a, b] of faces) {
        const room = roomAt(sx, sz);
        if (!room) continue;
        const m = paintMats[room.id];
        const e = 0.012;
        let box;
        if (side === 'z-') box = [a, w.z0 - e, b, w.z0];
        else if (side === 'z+') box = [a, w.z1, b, w.z1 + e];
        else if (side === 'x-') box = [w.x0 - e, a, w.x0, b];
        else box = [w.x1, a, w.x1 + e, b];
        sb.add(m, box[0], w.y0, box[1], box[2], H, box[3], 2);
        // skirting boards and a picture rail along every painted wall
        if (w.y0 === 0 && room.id !== 'vault') {
          const k = 0.016;
          const sk = side === 'z-' ? [box[0], box[1] - k, box[2], box[1]] : side === 'z+' ? [box[0], box[3], box[2], box[3] + k]
            : side === 'x-' ? [box[0] - k, box[1], box[0], box[3]] : [box[2], box[1], box[2] + k, box[3]];
          trim.aabb(sk[0], 0, sk[1], sk[2], 0.1, sk[3], '#f3f1ec');
          trim.aabb(sk[0], H - 0.07, sk[1], sk[2], H - 0.02, sk[3], '#f3f1ec');
        }
      }
    }
    // kitchen splashback tiles behind the counters
    const splash = this.own(new THREE.MeshStandardMaterial({ map: tileTex('#dfe7e6', '#b9c2c1', 10).map, roughness: 0.25 }));
    sb.add(splash, 6.88, 0.92, -4.8, 6.9, 1.55, -1.2, 1.2);
    sb.add(splash, 3.4, 0.92, -0.12, 6.15, 1.25, -0.1, 1.2);
    sb.build(this.root);
    this.root.add(trim.build(WOOD));
  }

  // ------------------------------------------------------------------ doors, arches, windows
  buildOpenings() {
    const P = this.pal;
    const w = new Batcher(), m = new Batcher();
    const casing = '#f3f1ec';
    // door and arch frames on both faces
    for (const d of HOUSE_DOORS) {
      const top = d.arch ? 2.3 : 2.1;
      for (const s of [-1, 1]) {
        const x = d.at + s * (T + 0.012);
        w.aabb(x - 0.015, 0, d.a - 0.07, x + 0.015, top + 0.07, d.a, casing);
        w.aabb(x - 0.015, 0, d.b, x + 0.015, top + 0.07, d.b + 0.07, casing);
        w.aabb(x - 0.015, top, d.a - 0.07, x + 0.015, top + 0.07, d.b + 0.07, casing);
      }
      // the inside of the opening
      w.aabb(d.at - T, top - 0.01, d.a, d.at + T, top, d.b, casing);
    }
    // the open room doors
    for (const l of houseDoorLeaves()) {
      w.aabb(l.x0, 0.01, l.z0, l.x1, 2.05, l.z1, '#f6f4ef');
      // raised panels on both faces
      for (const z of [l.z0 - 0.006, l.z1]) {
        w.aabb(l.x0 + 0.12, 1.15, z, l.x1 - 0.12, 1.9, z + 0.006, '#ece9e2');
        w.aabb(l.x0 + 0.12, 0.15, z, l.x1 - 0.12, 0.95, z + 0.006, '#ece9e2');
      }
      const hx = l.side < 0 ? l.x0 + 0.08 : l.x1 - 0.08;
      m.aabb(hx - 0.06, 0.98, l.z0 - 0.05, hx + 0.06, 1.0, l.z1 + 0.05, '#b8b2a6');
    }
    // the front door, seen from inside
    const fz = HOUSE.maxZ - T;
    w.aabb(-0.55, 0, fz - 0.05, 0.55, 2.15, fz, P.furniture);
    for (const [y0, y1] of [[0.15, 0.95], [1.15, 1.95]]) for (const [x0, x1] of [[-0.45, -0.06], [0.06, 0.45]]) w.aabb(x0, y0, fz - 0.06, x1, y1, fz - 0.05, shade(P.furniture, 0.05));
    for (const x of [-0.62, 0.55]) w.aabb(x, 0, fz - 0.07, x + 0.07, 2.22, fz, casing);
    w.aabb(-0.62, 2.15, fz - 0.07, 0.62, 2.22, fz, casing);
    m.aabb(0.36, 0.98, fz - 0.12, 0.46, 1.01, fz - 0.05, '#c9a253');
    m.box(0.41, 1.12, fz - 0.06, 0.07, 0.12, 0.02, '#c9a253');
    // windows: frame, glass (the view outside), sill and curtains in the living room and bedroom
    this.windowMat = this.own(new THREE.MeshStandardMaterial({ map: this.own(windowTexture()), emissive: '#ffffff', emissiveMap: null, emissiveIntensity: 0.0, roughness: 0.1, metalness: 0 }));
    this.windowMat.emissiveMap = this.windowMat.map;
    const cloth = new Batcher();
    for (const win of HOUSE_WINDOWS) {
      const { a, b, y0, y1 } = win;
      let inward, plane;
      if (win.axis === 'x') { inward = win.at >= 0 ? -1 : 1; plane = win.at + inward * T; } else { inward = win.at > 0 ? -1 : 1; plane = win.at + inward * T; }
      const ax = win.axis === 'x';
      const put = (batch, u0, uy0, d0, u1, uy1, d1, col) => {
        if (ax) batch.aabb(u0, uy0, Math.min(plane + inward * d0, plane + inward * d1), u1, uy1, Math.max(plane + inward * d0, plane + inward * d1), col);
        else batch.aabb(Math.min(plane + inward * d0, plane + inward * d1), uy0, u0, Math.max(plane + inward * d0, plane + inward * d1), uy1, u1, col);
      };
      // the glass shows the garden; frame, mullion and a deep sill
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(b - a, y1 - y0), this.windowMat);
      const c = (a + b) / 2, cy = (y0 + y1) / 2;
      if (ax) { glass.position.set(c, cy, plane + inward * 0.02); glass.rotation.y = inward > 0 ? 0 : Math.PI; } else { glass.position.set(plane + inward * 0.02, cy, c); glass.rotation.y = inward > 0 ? Math.PI / 2 : -Math.PI / 2; }
      this.root.add(glass);
      put(w, a - 0.06, y0 - 0.06, 0, a, y1 + 0.06, 0.05, casing);
      put(w, b, y0 - 0.06, 0, b + 0.06, y1 + 0.06, 0.05, casing);
      put(w, a - 0.06, y1, 0, b + 0.06, y1 + 0.06, 0.05, casing);
      put(w, a - 0.1, y0 - 0.08, 0, b + 0.1, y0, 0.16, casing);
      put(w, c - 0.02, y0, 0.01, c + 0.02, y1, 0.04, casing);
      put(w, a, cy - 0.02, 0.01, b, cy + 0.02, 0.04, casing);
      const living = (ax && win.at === 0 && b < 0) || (!ax && win.at === HOUSE.minX);
      if (living) {
        put(cloth, a - 0.42, 0.04, 0.08, a - 0.06, y1 + 0.32, 0.14, P.curtain);
        put(cloth, b + 0.06, 0.04, 0.08, b + 0.42, y1 + 0.32, 0.14, P.curtain);
        put(m, a - 0.5, y1 + 0.33, 0.1, b + 0.5, y1 + 0.36, 0.13, '#3b3631');
      }
    }
    this.root.add(w.build(WOOD), m.build(METAL), cloth.build(SOFT));
  }

  // ------------------------------------------------------------------ furniture
  buildFurniture(r) {
    const P = this.pal;
    const wd = new Batcher(), soft = new Batcher(), met = new Batcher(), gl = new Batcher();
    const fw = P.furniture, fwd = shade(fw, -0.08);
    const lamps = [];
    for (const f of houseFurniture()) {
      const F = frameOf(f), { W, D } = F;
      switch (f.kind) {
        case 'sofa': {
          const c = P.sofa, c2 = shade(c, 0.05), c3 = shade(c, -0.06);
          for (const [u, v] of [[0.08, 0.08], [W - 0.08, 0.08], [0.08, D - 0.08], [W - 0.08, D - 0.08]]) F.aabb(wd, u - 0.03, 0, v - 0.03, u + 0.03, 0.09, v + 0.03, '#2b2420');
          F.aabb(soft, 0, 0.09, 0, W, 0.4, D, c3);
          F.aabb(soft, 0, 0.4, 0, W, 0.86, 0.22, c);
          F.aabb(soft, 0, 0.4, 0, 0.18, 0.64, D, c);
          F.aabb(soft, W - 0.18, 0.4, 0, W, 0.64, D, c);
          const n = 3, cw = (W - 0.36) / n;
          for (let i = 0; i < n; i++) {
            F.aabb(soft, 0.18 + i * cw + 0.01, 0.4, 0.22, 0.18 + (i + 1) * cw - 0.01, 0.53, D - 0.02, c2);
            F.aabb(soft, 0.18 + i * cw + 0.02, 0.53, 0.2, 0.18 + (i + 1) * cw - 0.02, 0.84, 0.36, c2);
          }
          F.aabb(soft, 0.24, 0.53, 0.36, 0.62, 0.86, 0.48, P.accent);
          F.aabb(soft, W - 0.62, 0.53, 0.36, W - 0.24, 0.86, 0.48, shade(P.curtain, -0.1));
          break;
        }
        case 'armchair': {
          const c = shade(P.accent, -0.05);
          F.aabb(wd, 0.06, 0, 0.06, W - 0.06, 0.1, D - 0.06, '#2b2420');
          F.aabb(soft, 0, 0.1, 0, W, 0.42, D, c);
          F.aabb(soft, 0, 0.42, 0, W, 0.92, 0.18, c);
          F.aabb(soft, 0, 0.42, 0, 0.13, 0.62, D, c);
          F.aabb(soft, W - 0.13, 0.42, 0, W, 0.62, D, c);
          F.aabb(soft, 0.14, 0.42, 0.18, W - 0.14, 0.52, D - 0.02, shade(c, 0.06));
          break;
        }
        case 'coffeeTable':
          F.aabb(wd, 0, 0.38, 0, W, 0.42, D, fw);
          F.aabb(wd, 0.06, 0.08, 0.06, W - 0.06, 0.1, D - 0.06, fwd);
          for (const [u, v] of [[0.05, 0.05], [W - 0.05, 0.05], [0.05, D - 0.05], [W - 0.05, D - 0.05]]) F.aabb(wd, u - 0.025, 0, v - 0.025, u + 0.025, 0.38, v + 0.025, fwd);
          F.aabb(soft, 0.12, 0.42, 0.12, 0.42, 0.45, 0.34, '#c94f3d');
          F.aabb(soft, 0.14, 0.45, 0.14, 0.4, 0.465, 0.32, '#e8e2d6');
          break;
        case 'tvStand': {
          F.aabb(wd, 0, 0.06, 0, W, 0.5, D, '#2d2a28');
          F.aabb(wd, 0.04, 0, 0.04, W - 0.04, 0.06, D - 0.04, '#1c1a19');
          for (let i = 1; i < 3; i++) F.aabb(wd, (W * i) / 3 - 0.005, 0.1, D, (W * i) / 3 + 0.005, 0.46, D + 0.004, '#1c1a19');
          // the television on its foot
          F.aabb(met, W / 2 - 0.15, 0.5, 0.12, W / 2 + 0.15, 0.52, 0.3, '#202124');
          F.aabb(met, W / 2 - 0.03, 0.52, 0.18, W / 2 + 0.03, 0.62, 0.22, '#202124');
          F.aabb(gl, W / 2 - 0.72, 0.62, 0.18, W / 2 + 0.72, 1.44, 0.22, '#0d0e10');
          break;
        }
        case 'bookshelf': {
          const c = fw;
          F.aabb(wd, 0, 0, 0, W, f.h, 0.03, fwd);
          F.aabb(wd, 0, 0, 0, 0.03, f.h, D, c);
          F.aabb(wd, W - 0.03, 0, 0, W, f.h, D, c);
          const shelves = 5;
          for (let i = 0; i <= shelves; i++) {
            const y = 0.05 + (i * (f.h - 0.1)) / shelves;
            F.aabb(wd, 0, y, 0, W, y + 0.025, D, c);
            if (i === shelves) continue;
            // books, leaning a little now and then
            let u = 0.05;
            while (u < W - 0.1) {
              const bw = r.float(0.025, 0.06), bh = r.float(0.18, 0.3);
              if (r.chance(0.08)) { u += r.float(0.08, 0.2); continue; }
              const col = r.pick(['#7b2d26', '#2d4a6b', '#c9a24a', '#3f5e3a', '#e8e2d6', '#1f1f22', '#8a5a3b', '#a9b4bd']);
              F.aabb(soft, u, y + 0.025, 0.04, u + bw, y + 0.025 + bh, D - 0.03, col);
              u += bw + 0.004;
            }
          }
          break;
        }
        case 'plant': {
          const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2, rad = (f.x1 - f.x0) / 2;
          const pot = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.9, rad * 0.7, 0.42, 16), new THREE.MeshStandardMaterial({ color: r.pick(['#d9d2c5', '#3a3633', '#b86b4b']), roughness: 0.6 }));
          this.owned.push(pot.material);
          pot.position.set(cx, 0.21, cz);
          pot.castShadow = true;
          this.root.add(pot);
          for (let i = 0; i < 5; i++) {
            const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(rad * r.float(0.7, 1.05), 1), LEAF);
            leaf.position.set(cx + r.float(-0.12, 0.12), 0.42 + (f.h - 0.42) * (0.35 + i * 0.14), cz + r.float(-0.12, 0.12));
            leaf.scale.set(1, r.float(0.8, 1.3), 1);
            leaf.castShadow = true;
            this.root.add(leaf);
          }
          break;
        }
        case 'bed': {
          F.aabb(wd, 0, 0, 0, W, 0.3, D, fw);
          F.aabb(wd, 0, 0, 0, W, 1.05, 0.06, fwd);
          F.aabb(soft, 0.05, 0.86, 0.06, W - 0.05, 1.0, 0.12, shade(P.accent, -0.12));
          F.aabb(soft, 0.04, 0.3, 0.06, W - 0.04, 0.52, D - 0.04, '#f1eee8');
          F.aabb(soft, 0.15, 0.52, 0.12, W / 2 - 0.05, 0.64, 0.5, '#fbfaf7');
          F.aabb(soft, W / 2 + 0.05, 0.52, 0.12, W - 0.15, 0.64, 0.5, '#fbfaf7');
          F.aabb(soft, 0.02, 0.5, 0.62, W - 0.02, 0.58, D - 0.02, P.duvet);
          F.aabb(soft, 0.0, 0.3, 0.62, 0.03, 0.56, D - 0.02, P.duvet);
          F.aabb(soft, W - 0.03, 0.3, 0.62, W, 0.56, D - 0.02, P.duvet);
          F.aabb(soft, 0.02, 0.58, D - 0.55, W - 0.02, 0.6, D - 0.2, shade(P.accent, 0.05));
          break;
        }
        case 'nightstand': {
          const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
          wd.aabb(f.x0, 0.06, f.z0, f.x1, f.h, f.z1, fw);
          wd.aabb(f.x0 + 0.03, 0, f.z0 + 0.03, f.x1 - 0.03, 0.06, f.z1 - 0.03, fwd);
          wd.aabb(f.x0 + 0.03, 0.3, f.z1, f.x1 - 0.03, 0.31, f.z1 + 0.004, fwd);
          met.aabb(cx - 0.05, 0.4, f.z1, cx + 0.05, 0.42, f.z1 + 0.02, '#b9a77d');
          lamps.push([cx, f.h, cz]);
          break;
        }
        case 'wardrobe':
          F.aabb(wd, 0, 0, 0, W, f.h, D, fw);
          F.aabb(wd, W / 2 - 0.004, 0.05, D, W / 2 + 0.004, f.h - 0.05, D + 0.004, fwd);
          F.aabb(wd, 0, f.h - 0.06, 0, W, f.h, D + 0.02, fwd);
          for (const u of [W / 2 - 0.08, W / 2 + 0.06]) F.aabb(met, u, 0.9, D, u + 0.02, 1.25, D + 0.03, '#b9a77d');
          break;
        case 'dresser':
          F.aabb(wd, 0, 0.08, 0, W, f.h, D, fw);
          F.aabb(wd, 0.03, 0, 0.03, W - 0.03, 0.08, D - 0.03, fwd);
          for (let i = 0; i < 3; i++) {
            const y = 0.12 + i * 0.24;
            F.aabb(wd, 0.03, y + 0.21, D, W - 0.03, y + 0.215, D + 0.004, fwd);
            F.aabb(met, W / 2 - 0.08, y + 0.1, D, W / 2 + 0.08, y + 0.12, D + 0.02, '#b9a77d');
          }
          F.aabb(gl, 0.25, 1.05, -0.0, W - 0.25, 1.85, 0.02, '#c6d2d8');
          F.aabb(wd, 0.2, 1.0, -0.01, W - 0.2, 1.05, 0.03, fwd);
          break;
        case 'counter': {
          const cab = P.cabinet;
          F.aabb(wd, 0, 0.1, 0, W, f.h - 0.04, D, cab);
          F.aabb(wd, 0.02, 0, 0.05, W - 0.02, 0.1, D - 0.05, '#2a2827');
          F.aabb(gl, -0.01, f.h - 0.04, 0, W + 0.01, f.h, D + 0.03, '#d9d4cc');
          const n = Math.max(2, Math.round(W / 0.6));
          for (let i = 0; i < n; i++) {
            const u0 = (W * i) / n, u1 = (W * (i + 1)) / n;
            F.aabb(wd, u0 + 0.005, 0.13, D, u1 - 0.005, f.h - 0.08, D + 0.015, shade(cab, 0.03));
            F.aabb(met, (u0 + u1) / 2 - 0.1, f.h - 0.16, D + 0.015, (u0 + u1) / 2 + 0.1, f.h - 0.14, D + 0.035, '#b8b2a6');
          }
          if (f.sink) {
            F.aabb(met, W / 2 - 0.35, f.h - 0.02, 0.1, W / 2 + 0.35, f.h + 0.005, D - 0.08, '#aeb4b9');
            F.aabb(met, W / 2 - 0.02, f.h, 0.05, W / 2 + 0.02, f.h + 0.32, 0.09, '#c3c8cd');
            F.aabb(met, W / 2 - 0.02, f.h + 0.29, 0.05, W / 2 + 0.02, f.h + 0.32, 0.25, '#c3c8cd');
          } else {
            // the hob, the oven under it, a kettle and a chopping board
            F.aabb(gl, 0.6, f.h, 0.06, 1.2, f.h + 0.01, D - 0.06, '#121314');
            for (const [u, v] of [[0.75, 0.2], [1.05, 0.2], [0.75, 0.42], [1.05, 0.42]]) F.aabb(met, u - 0.08, f.h + 0.01, v - 0.08, u + 0.08, f.h + 0.012, v + 0.08, '#3a3c3f');
            F.aabb(gl, 0.62, 0.25, D + 0.016, 1.18, 0.72, D + 0.02, '#1b1c1e');
            F.aabb(met, 1.9, f.h, 0.2, 2.06, f.h + 0.2, 0.36, '#d0d3d6');
            F.aabb(wd, 2.4, f.h, 0.12, 2.8, f.h + 0.02, 0.4, '#c49a6c');
            // wall cabinets above
            F.aabb(wd, 0, 1.6, -0.0, W, 2.3, 0.34, cab);
            for (let i = 0; i < n; i++) F.aabb(wd, (W * i) / n + 0.005, 1.62, 0.34, (W * (i + 1)) / n - 0.005, 2.28, 0.35, shade(cab, 0.03));
          }
          break;
        }
        case 'fridge':
          F.aabb(met, 0, 0, 0, W, f.h, D, '#d3d6d9');
          F.aabb(met, 0.01, 1.22, D, W - 0.01, 1.23, D + 0.004, '#8e9398');
          F.aabb(met, W - 0.1, 0.5, D, W - 0.07, 1.15, D + 0.05, '#aab0b5');
          F.aabb(met, W - 0.1, 1.3, D, W - 0.07, 1.8, D + 0.05, '#aab0b5');
          break;
        case 'table': {
          F.aabb(wd, 0, f.h - 0.04, 0, W, f.h, D, fw);
          for (const [u, v] of [[0.08, 0.08], [W - 0.08, 0.08], [0.08, D - 0.08], [W - 0.08, D - 0.08]]) F.aabb(wd, u - 0.03, 0, v - 0.03, u + 0.03, f.h - 0.04, v + 0.03, fwd);
          // a bowl of fruit and two place mats
          F.aabb(soft, W / 2 - 0.12, f.h, D / 2 - 0.12, W / 2 + 0.12, f.h + 0.07, D / 2 + 0.12, '#e8e2d6');
          for (const [u, col] of [[-0.05, '#e0a43a'], [0.04, '#c4402f'], [0.0, '#7fa046']]) F.aabb(soft, W / 2 + u - 0.035, f.h + 0.07, D / 2 - 0.035 + u, W / 2 + u + 0.035, f.h + 0.13, D / 2 + 0.035 + u, col);
          for (const u of [0.4, W - 0.4]) for (const v of [0.18, D - 0.18]) F.aabb(soft, u - 0.17, f.h, v - 0.12, u + 0.17, f.h + 0.004, v + 0.12, '#cfc6b6');
          break;
        }
        case 'chair': {
          const col = f.office ? '#26282b' : fw;
          const bat = f.office ? met : wd;
          F.aabb(f.office ? soft : wd, 0, 0.42, 0, W, 0.47, D, f.office ? '#2c2e31' : col);
          if (f.office) {
            F.aabb(met, W / 2 - 0.025, 0.08, D / 2 - 0.025, W / 2 + 0.025, 0.42, D / 2 + 0.025, '#3a3c3f');
            F.aabb(met, W / 2 - 0.25, 0.04, D / 2 - 0.02, W / 2 + 0.25, 0.08, D / 2 + 0.02, '#3a3c3f');
            F.aabb(met, W / 2 - 0.02, 0.04, D / 2 - 0.25, W / 2 + 0.02, 0.08, D / 2 + 0.25, '#3a3c3f');
            F.aabb(soft, 0.02, 0.5, -0.02, W - 0.02, 1.05, 0.05, '#2c2e31');
          } else {
            for (const [u, v] of [[0.03, 0.03], [W - 0.03, 0.03], [0.03, D - 0.03], [W - 0.03, D - 0.03]]) F.aabb(bat, u - 0.018, 0, v - 0.018, u + 0.018, 0.42, v + 0.018, col);
            F.aabb(bat, 0.01, 0.47, 0, W - 0.01, 0.95, 0.03, col);
            F.aabb(soft, 0.03, 0.47, 0.03, W - 0.03, 0.5, D - 0.03, P.accent);
          }
          break;
        }
        case 'desk': {
          F.aabb(wd, 0, f.h - 0.04, 0, W, f.h, D, fw);
          F.aabb(wd, 0, 0, 0, 0.42, f.h - 0.04, D, fwd);
          for (let i = 0; i < 3; i++) F.aabb(met, 0.16, 0.18 + i * 0.22, D, 0.26, 0.2 + i * 0.22, D + 0.02, '#b9a77d');
          F.aabb(wd, W - 0.05, 0, 0.05, W - 0.02, f.h - 0.04, D - 0.05, fwd);
          // a laptop, a lamp, papers
          F.aabb(met, W / 2 - 0.18, f.h, D / 2 - 0.12, W / 2 + 0.18, f.h + 0.015, D / 2 + 0.12, '#9aa0a6');
          F.aabb(gl, W / 2 - 0.18, f.h + 0.015, D / 2 - 0.14, W / 2 + 0.18, f.h + 0.25, D / 2 - 0.12, '#15171a');
          F.aabb(soft, W - 0.5, f.h, 0.3, W - 0.22, f.h + 0.01, 0.62, '#f4f1ea');
          lamps.push([...F.toWorld(W - 0.2, 0.15), f.h]);
          break;
        }
        case 'globe': {
          const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
          wd.aabb(cx - 0.15, 0, cz - 0.15, cx + 0.15, 0.04, cz + 0.15, fwd);
          wd.aabb(cx - 0.02, 0.04, cz - 0.02, cx + 0.02, 0.62, cz + 0.02, fwd);
          const g = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 16), new THREE.MeshStandardMaterial({ color: '#4f7aa0', roughness: 0.4 }));
          this.owned.push(g.material);
          g.position.set(cx, 0.82, cz);
          g.rotation.z = 0.4;
          g.castShadow = true;
          this.root.add(g);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.012, 6, 32), STEEL);
          ring.position.copy(g.position);
          ring.rotation.set(0, Math.PI / 2, 0.4);
          this.root.add(ring);
          break;
        }
        case 'sideTable': {
          const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
          wd.aabb(f.x0, f.h - 0.03, f.z0, f.x1, f.h, f.z1, fw);
          wd.aabb(cx - 0.025, 0, cz - 0.025, cx + 0.025, f.h - 0.03, cz + 0.025, fwd);
          lamps.push([cx, f.h, cz]);
          break;
        }
        case 'console':
          F.aabb(wd, 0, f.h - 0.04, 0, W, f.h, D, fw);
          for (const u of [0.04, W - 0.04]) for (const v of [0.04, D - 0.04]) F.aabb(wd, u - 0.02, 0, v - 0.02, u + 0.02, f.h - 0.04, v + 0.02, fwd);
          F.aabb(soft, W / 2 - 0.12, f.h, D / 2 - 0.08, W / 2 + 0.12, f.h + 0.05, D / 2 + 0.08, '#c8b8a2');
          F.aabb(gl, 0.1, 1.2, -0.0, W - 0.1, 1.9, 0.02, '#c6d2d8');
          break;
        case 'coatRack': {
          const cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
          wd.aabb(cx - 0.02, 0, cz - 0.02, cx + 0.02, f.h, cz + 0.02, fwd);
          wd.aabb(cx - 0.18, 0, cz - 0.02, cx + 0.18, 0.03, cz + 0.02, fwd);
          wd.aabb(cx - 0.02, 0, cz - 0.18, cx + 0.02, 0.03, cz + 0.18, fwd);
          soft.aabb(cx - 0.16, 0.95, cz - 0.1, cx + 0.04, 1.7, cz + 0.12, '#3d4652');
          soft.aabb(cx - 0.11, 1.72, cz - 0.11, cx + 0.11, 1.84, cz + 0.11, '#6b5844');
          break;
        }
        case 'vaultShelf': {
          const sx0 = f.x0, sx1 = f.x1, sz0 = f.z0, sz1 = f.z1;
          for (const [x, z] of [[sx0 + 0.03, sz0 + 0.03], [sx1 - 0.03, sz0 + 0.03], [sx0 + 0.03, sz1 - 0.03], [sx1 - 0.03, sz1 - 0.03]]) met.aabb(x - 0.02, 0, z - 0.02, x + 0.02, f.h, z + 0.02, '#6f757b');
          for (let i = 0; i < 4; i++) { const y = 0.12 + i * 0.58; met.aabb(sx0, y, sz0, sx1, y + 0.025, sz1, '#7e848a'); }
          break;
        }
        default:
          wd.aabb(f.x0, 0, f.z0, f.x1, f.h, f.z1, fw);
      }
    }
    // rugs: living room, bedroom, the hall runner
    soft.aabb(-5.8, 0, -4.9, -3.2, 0.012, -2.2, shade(P.carpet, -0.05));
    soft.aabb(-5.6, 0, -8.9, -3.0, 0.012, -7.1, P.curtain);
    soft.aabb(-0.55, 0, -9.8, 0.55, 0.01, -1.6, shade(P.accent, -0.15));
    soft.aabb(-0.45, 0, -1.0, 0.45, 0.015, -0.3, '#5a4a3a');
    this.root.add(wd.build(WOOD), soft.build(SOFT), met.build(METAL), gl.build(GLOSS));
    // table lamps: a base and a glowing shade
    this.lampMat = this.own(new THREE.MeshStandardMaterial({ color: '#f6ead2', emissive: '#ffd9a0', emissiveIntensity: 0.6, roughness: 0.8, side: THREE.DoubleSide }));
    for (const [x, y, z] of lamps) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.28, 12), STEEL);
      base.position.set(x, y + 0.14, z);
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.2, 16, 1, true), this.lampMat);
      sh.position.set(x, y + 0.36, z);
      this.root.add(base, sh);
    }
  }

  // ------------------------------------------------------------------ the vault: steel door, keypad, the loot
  buildVault(kind, r) {
    const vt = V.wall / 2;
    const fb = new Batcher();
    // a heavy steel frame around the opening (study side) and steel lining inside the doorway
    const zf = V.z1 + vt;
    fb.aabb(V.a - 0.16, 0, zf, V.a, 2.42, zf + 0.06, '#5f656b');
    fb.aabb(V.b, 0, zf, V.b + 0.16, 2.42, zf + 0.06, '#5f656b');
    fb.aabb(V.a - 0.16, 2.26, zf, V.b + 0.16, 2.42, zf + 0.06, '#5f656b');
    fb.aabb(V.a, 2.25, V.z1 - vt, V.b, 2.3, V.z1 + vt, '#4d5258');
    this.root.add(fb.build(METAL));
    // the door turns about a pivot hidden in the wall beside the opening: closed it fills the gap
    // (x a..b, z -8.56..-8.2), open it stands in the study exactly where its collider is
    const door = new THREE.Group();
    // a quarter turn about (px, pz) maps x a..b, z zf-D..zf onto x b..b+D, z zf..zf+(b-a) when
    // px - pz = b - zf + D and px + pz = zf + b: the middle of the D x D square at the hinge corner
    const D = 0.36;
    const piv = [V.b + D / 2, zf - D / 2];
    door.position.set(piv[0], 0, piv[1]);
    const L0 = V.a - piv[0], L1 = V.b - piv[0], B0 = zf - D - piv[1], B1 = zf - piv[1];
    const Wd = L1 - L0;
    const db = new Batcher();
    db.aabb(L0 + 0.01, 0.01, B0, L1 - 0.01, 2.24, B1, '#8d949b');
    // machined face: a raised panel, bolts along the free edge
    db.aabb(L0 + 0.12, 0.25, B1, L1 - 0.12, 2.0, B1 + 0.025, '#a3aab1');
    for (let y = 0.35; y < 2.1; y += 0.42) db.box(L0 + 0.01, y, (B0 + B1) / 2, 0.08, 0.1, 0.1, '#c9ced3');
    // the keypad and its screen
    db.aabb(L0 + 0.2, 1.25, B1 + 0.025, L0 + 0.48, 1.62, B1 + 0.07, '#24272b');
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) db.box(L0 + 0.27 + i * 0.07, 1.31 + j * 0.06, B1 + 0.075, 0.045, 0.035, 0.012, '#4a4f55');
    door.add(db.build(METAL));
    this.keypad = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.07), this.own(new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ff3b30', emissiveIntensity: 1.6 })));
    this.keypad.position.set(L0 + 0.34, 1.55, B1 + 0.072);
    door.add(this.keypad);
    // the big wheel
    const wheel = new THREE.Group();
    wheel.position.set(L0 + Wd / 2, 1.12, B1 + 0.06);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 10, 40), STEEL);
    wheel.add(rim);
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.03), STEEL);
      sp.rotation.z = (i * Math.PI) / 3;
      wheel.add(sp);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.08, 20), STEEL);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    door.add(wheel);
    door.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.root.add(door);
    this.vaultDoor = door;
    this.wheel = wheel;
    // the loot on the shelves (it disappears once taken)
    const loot = new THREE.Group();
    const cash = new Batcher(), gold = new Batcher(), box = new Batcher();
    const shelfY = (i) => 0.12 + i * 0.58 + 0.025;
    const stackCash = (x, y, z, n, alongX = true) => {
      for (let k = 0; k < n; k++) {
        const ox = alongX ? k * 0.17 : 0, oz = alongX ? 0 : k * 0.17;
        const hgt = 0.06 + ((k * 7) % 3) * 0.03;
        cash.aabb(x + ox, y, z + oz, x + ox + 0.155, y + hgt, z + oz + 0.07, '#5f8f5a');
        cash.aabb(x + ox + 0.06, y, z + oz - 0.002, x + ox + 0.09, y + hgt + 0.002, z + oz + 0.072, '#e8dfc4');
      }
    };
    const bars = (x, y, z, n) => {
      for (let k = 0; k < n; k++) gold.box(x + (k % 4) * 0.13, y + 0.025 + Math.floor(k / 4) * 0.05, z, 0.11, 0.045, 0.05, '#e2b34a');
    };
    // back shelves (x 4.7..6.95, z -10.95..-10.5) and the side shelf (x 6.5..6.95, z -10.4..-9.0)
    stackCash(4.8, shelfY(1), -10.85, 6);
    stackCash(4.8, shelfY(2), -10.85, 4);
    bars(5.6, shelfY(2), -10.75, 8);
    bars(4.85, shelfY(0), -10.75, 8);
    stackCash(6.58, shelfY(1), -10.3, 7, false);
    if (kind === 'jewels') {
      for (let k = 0; k < 5; k++) {
        box.aabb(6.55, shelfY(2), -10.3 + k * 0.26, 6.85, shelfY(2) + 0.08, -10.12 + k * 0.26, k % 2 ? '#5a1f2f' : '#1f2f5a');
        const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), new THREE.MeshStandardMaterial({ color: ['#7fe3ff', '#ff5d8f', '#9cff7a'][k % 3], emissive: ['#2fb5d9', '#c9305e', '#4fb52e'][k % 3], emissiveIntensity: 0.6, roughness: 0.05, metalness: 0.3 }));
        this.owned.push(gem.material);
        gem.position.set(6.7, shelfY(2) + 0.12, -10.21 + k * 0.26);
        loot.add(gem);
      }
      for (let k = 0; k < 3; k++) {
        const neck = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 24), GOLD);
        neck.rotation.x = Math.PI / 2;
        neck.position.set(5.0 + k * 0.3, shelfY(3) + 0.01, -10.72);
        loot.add(neck);
      }
    } else if (kind === 'art') {
      const tex = this.own(paintingTexture(this.id * 31 + 7));
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.68), this.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })));
      pic.position.set(5.2, 1.35, -10.42);
      pic.rotation.x = -0.12;
      loot.add(pic);
      box.aabb(4.72, 0.95, -10.5, 5.68, 1.0, -10.38, '#c9a253');
      box.aabb(4.72, 1.68, -10.5, 5.68, 1.73, -10.38, '#c9a253');
    } else {
      bars(5.6, shelfY(0), -10.75, 8);
      stackCash(4.8, shelfY(3), -10.85, 5);
      bars(6.58, shelfY(2), -10.2, 8);
    }
    // a pile of cash bags on the floor
    for (let k = 0; k < 3; k++) {
      const bag = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), this.own(new THREE.MeshStandardMaterial({ color: '#c7b28a', roughness: 0.95 })));
      bag.scale.set(1, 1.15, 1);
      bag.position.set(5.0 + k * 0.38, 0.19, -9.4 - (k % 2) * 0.25);
      bag.castShadow = true;
      loot.add(bag);
    }
    loot.add(cash.build(SOFT), gold.build(GOLD), box.build(SOFT));
    this.root.add(loot);
    this.loot = loot;
  }

  // ------------------------------------------------------------------ pictures, small things
  buildDecor() {
    const fb = new Batcher();
    const pic = (x, y, z, w, h, ry, seed) => {
      const tex = this.own(paintingTexture(seed));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.own(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 })));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      this.root.add(m);
      // the frame: four thin bars just behind the canvas edge
      const fx = Math.cos(ry), fz = -Math.sin(ry), nx = Math.sin(ry), nz = Math.cos(ry);
      const bar = (dx, dy, bw, bh) => fb.box(x + fx * dx - nx * 0.01, y + dy, z + fz * dx - nz * 0.01, Math.abs(fx) * bw + Math.abs(nx) * 0.03, bh, Math.abs(fz) * bw + Math.abs(nz) * 0.03, '#2b2420');
      bar(0, h / 2 + 0.025, w + 0.1, 0.05); bar(0, -h / 2 - 0.025, w + 0.1, 0.05);
      bar(w / 2 + 0.025, 0, 0.05, h); bar(-w / 2 - 0.025, 0, 0.05, h);
    };
    const id = this.id || 1;
    pic(-4.5, 1.6, -5.9 + 0.04, 1.3, 0.9, 0, id * 3 + 1);          // above the sofa
    pic(-1.6 - T - 0.02, 1.55, -9.6, 0.7, 0.9, -Math.PI / 2, id * 3 + 2); // bedroom, by the door
    pic(0, 1.8, HOUSE.minZ + T + 0.02, 0.8, 0.9, 0, id * 3 + 3);   // the end of the hall
    pic(HOUSE.hallX + T + 0.02, 1.6, -10.4, 0.55, 0.7, Math.PI / 2, id * 3 + 4); // study, by the desk
    pic(-HOUSE.hallX + T + 0.02, 1.6, -5.4, 0.6, 0.8, Math.PI / 2, id * 3 + 5); // hall, between the doors
    // a clock in the kitchen
    const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 28), this.own(new THREE.MeshStandardMaterial({ color: '#f4f2ee', roughness: 0.4 })));
    clock.rotation.x = Math.PI / 2;
    clock.position.set(3.6, 2.15, -5 + T + 0.03);
    this.root.add(clock);
    // hands at ten past ten, the way clocks always seem to be in a shop
    for (const [len, ang, z] of [[0.09, 0.55, 0.052], [0.13, 2.55, 0.055]]) {
      fb.box(3.6 + Math.cos(ang) * len / 2, 2.15 + Math.sin(ang) * len / 2, -5 + T + z, len, 0.014, 0.005, '#1e1e1e', 0, 0, ang);
    }
    this.root.add(fb.build(WOOD));
  }

  // ------------------------------------------------------------------ light
  buildLights() {
    const ceil = new THREE.CylinderGeometry(0.2, 0.2, 0.05, 20);
    this.ceilMat = this.own(new THREE.MeshStandardMaterial({ color: '#fff7ea', emissive: '#ffe6c4', emissiveIntensity: 0.9 }));
    const spots = [[0, -2.6], [0, -8.2], [-4.3, -3.0], [-4.3, -8.5], [4.3, -2.5], [3.6, -7.5], [5.65, -9.7]];
    for (const [x, z] of spots) {
      const m = new THREE.Mesh(ceil, this.ceilMat);
      m.position.set(x, H - 0.03, z);
      this.root.add(m);
    }
    const add = (x, z, i, d, c = '#ffe3c0') => { const l = new THREE.PointLight(c, i, d, 1.5); l.position.set(x, H - 0.35, z); this.root.add(l); return l; };
    add(0, -2.6, 1.6, 7); add(0, -8.2, 1.4, 7);
    add(-4.3, -3.0, 2.2, 8); add(-4.3, -8.5, 1.8, 8);
    add(4.3, -2.5, 2.2, 8, '#fff0dc'); add(3.8, -7.6, 1.8, 8);
    this.vaultLight = add(5.65, -9.7, 1.4, 5, '#e8f0ff');
    // the alarm: red beacons that flash once it goes off
    this.alarmMat = this.own(new THREE.MeshStandardMaterial({ color: '#5a0d0d', emissive: '#ff1a1a', emissiveIntensity: 0 }));
    for (const [x, z] of [[0, -0.6], [3.0, -5.3], [-1.9, -6.0]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.1), this.alarmMat);
      b.position.set(x, H - 0.12, z);
      this.root.add(b);
    }
    this.alarmLight = add(2, -5, 0, 14, '#ff2020');
  }

  // ------------------------------------------------------------------ state
  /** vaultOpen / looted / alarm / cracking, from the player's contract. */
  setState(st) {
    const s = this.state;
    const changed = s.looted !== !!st.looted || this.fresh;
    Object.assign(s, { vaultOpen: !!st.vaultOpen, looted: !!st.looted, alarm: !!st.alarm, cracking: !!st.cracking });
    if (changed) this.applyState(this.fresh);
    this.fresh = false;
  }

  applyState(snap) {
    if (!this.loot) return;
    this.loot.visible = !this.state.looted;
    if (snap) this.vaultT = this.state.vaultOpen ? 1 : 0;
  }

  /** Door swing, keypad and alarm lights, the daylight in the windows (clock in game minutes). */
  update(dt, clockMin = 720) {
    if (!this.id) return;
    this.t += dt;
    const s = this.state;
    this.vaultT = clamp(this.vaultT + (s.vaultOpen ? dt / 2.4 : -dt), 0, 1);
    const e = this.vaultT < 0.5 ? 2 * this.vaultT * this.vaultT : 1 - (-2 * this.vaultT + 2) ** 2 / 2;
    if (this.vaultDoor) this.vaultDoor.rotation.y = e * (Math.PI / 2);
    if (this.wheel) this.wheel.rotation.z = -this.vaultT * Math.PI * 1.5;
    if (this.keypad) {
      const m = this.keypad.material;
      if (s.vaultOpen) m.emissive.set('#2bd96b');
      else if (s.cracking) m.emissive.set(Math.sin(this.t * 14) > 0 ? '#ffb020' : '#5a3a00');
      else m.emissive.set('#ff3b30');
    }
    const blink = s.alarm ? (Math.sin(this.t * 9) > 0 ? 1 : 0.15) : 0;
    if (this.alarmMat) this.alarmMat.emissiveIntensity = blink * 3;
    if (this.alarmLight) this.alarmLight.intensity = blink * 5;
    // daylight through the windows: bright at noon, warm at sunset, dark at night
    const h = clockMin / 60;
    const day = h < 18.5 ? 1 : h < 19.6 ? 1 - (h - 18.5) / 1.1 : 0;
    if (this.windowMat) {
      this.windowMat.emissiveIntensity = 0.08 + day * 0.5;
      this.windowMat.emissive.set(h > 17.5 && h < 19.6 ? '#ffc9a0' : day > 0 ? '#ffffff' : '#4a5a8a');
    }
  }
}
