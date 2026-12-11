// Inside the police station: the cell block (doors open), showers, corridor, canteen, gym, the yard and the
// reception with the locked gate. Built from the floor plan in sim/jaillayout.js, so what you see is what you bump into.
import * as THREE from 'three';
import { JAIL, ROOMS, DOORS, GATE, EXIT_DOOR, jailWalls, jailFurniture, cellCenter } from '../sim/jaillayout.js';
import { Batcher } from './batch.js';
import { glow, plateTexture, VERTEX_TOON } from './materials.js';
import { SurfaceBatch, concreteTex, blockWallTex, tileTex, asphaltTex, rubberTex, linoTex, ceilingTex, castConcreteTex } from './textures.js';
import { Character, npcAppearance, ANIM, jailOutfit } from './character.js';
import { t } from '../i18n.js';

const H = JAIL.wallH;
const PAINTED_METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.5 });
const BAR = new THREE.MeshStandardMaterial({ color: '#59606b', roughness: 0.38, metalness: 0.65 });
const STEEL = new THREE.MeshStandardMaterial({ color: '#b9bec4', roughness: 0.25, metalness: 0.9 });

function floorMat(kind) {
  switch (kind) {
    case 'tiles': { const t2 = tileTex('#dfe6e8', '#8f999c', 8); return [new THREE.MeshStandardMaterial({ map: t2.map, bumpMap: t2.bump, bumpScale: 1.2, roughness: 0.35 }), 1.2]; }
    case 'rubber': return [new THREE.MeshStandardMaterial({ map: rubberTex(), roughness: 0.9 }), 2];
    case 'asphalt': return [new THREE.MeshStandardMaterial({ map: asphaltTex('#56575a'), roughness: 0.92 }), 6];
    case 'lino': return [new THREE.MeshStandardMaterial({ map: linoTex(), roughness: 0.42 }), 1.2];
    case 'cell': return [new THREE.MeshStandardMaterial({ map: concreteTex('#878580'), roughness: 0.62 }), 4];
    default: return [new THREE.MeshStandardMaterial({ map: concreteTex('#9a9893'), roughness: 0.4 }), 4];
  }
}

/** A sign plate with its own texture (printed: lit by the room; lit: glows). */
function plate(parent, texture, w, h, x, y, z, ry = 0, lit = false) {
  const mat = lit
    ? new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.5 })
    : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  parent.add(m);
  return m;
}

const inmateApp = (seed) => jailOutfit({ ...npcAppearance(seed, 'ped'), acc: seed % 3 === 0 ? 'beard' : 'none' });

export class JailView {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'jail';
    this.root.visible = false;
    this.signs = [];
    this.buildShell();
    this.buildBars();
    this.buildFurniture();
    this.buildDetails();
    this.buildLights();
    this.buildPeople();
  }

  // ------------------------------------------------------------------ floors, walls, ceilings
  buildShell() {
    const sb = new SurfaceBatch();
    for (const r of ROOMS) {
      const [mat, tile] = floorMat(r.kind);
      sb.add(mat, r.x0, -0.2, r.z0, r.x1, 0, r.z1, tile);
    }
    // ceilings over the covered rooms (the yard is open to the sky)
    const ceil = new THREE.MeshStandardMaterial({ map: ceilingTex(), roughness: 0.9 });
    for (const r of ROOMS) if (!r.open) sb.add(ceil, r.x0 - 0.15, H, r.z0 - 0.15, r.x1 + 0.15, H + 0.18, r.z1 + 0.15, 2.4);
    // walls: painted blocks with a darker band on the inside, rough concrete facing the yard
    const block = blockWallTex('#d6d1c4');
    const wallMat = new THREE.MeshStandardMaterial({ map: block.map, bumpMap: block.bump, bumpScale: 1.5, roughness: 0.86 });
    const band = blockWallTex('#56708a');
    const bandMat = new THREE.MeshStandardMaterial({ map: band.map, bumpMap: band.bump, bumpScale: 1.5, roughness: 0.6 });
    const yardMat = new THREE.MeshStandardMaterial({ map: castConcreteTex('#a8a49c'), roughness: 0.95 });
    const roomAt = (x, z) => ROOMS.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    const pieces = jailWalls().filter((w) => !w.bars).map((w) => ({ ...w, y0: 0 }));
    // the wall above each doorway
    for (const d of DOORS) {
      const t2 = JAIL.wall / 2;
      const tall = d.axis === 'x' && d.at === JAIL.midZ && d.a < JAIL.yardX;
      const h = tall ? JAIL.yardH : H;
      pieces.push(d.axis === 'x' ? { x0: d.a, z0: d.at - t2, x1: d.b, z1: d.at + t2, y0: 2.3, h } : { x0: d.at - t2, z0: d.a, x1: d.at + t2, z1: d.b, y0: 2.3, h });
    }
    for (const w of pieces) {
      const tall = w.h > H + 0.1;
      sb.add(tall ? yardMat : wallMat, w.x0, w.y0, w.z0, w.x1, w.h, w.z1, tall ? 3 : 2);
      // each long face: painted (and banded) when it faces a covered room
      const alongX = w.x1 - w.x0 >= w.z1 - w.z0;
      const faces = alongX
        ? [[(w.x0 + w.x1) / 2, w.z0 - 0.3, [w.x0, w.z0 - 0.012, w.x1, w.z0]], [(w.x0 + w.x1) / 2, w.z1 + 0.3, [w.x0, w.z1, w.x1, w.z1 + 0.012]]]
        : [[w.x0 - 0.3, (w.z0 + w.z1) / 2, [w.x0 - 0.012, w.z0, w.x0, w.z1]], [w.x1 + 0.3, (w.z0 + w.z1) / 2, [w.x1, w.z0, w.x1 + 0.012, w.z1]]];
      for (const [sx, sz, [a, b, c, d]] of faces) {
        const room = roomAt(sx, sz);
        if (!room || room.open) continue;
        if (tall) sb.add(wallMat, a, w.y0, b, c, Math.min(H, w.h), d, 2);
        if (w.y0 < 1.15) sb.add(bandMat, alongX ? a : a - 0.008, 0, alongX ? b - 0.008 : b, alongX ? c : c + 0.008, 1.15, alongX ? d + 0.008 : d, 2);
      }
    }
    sb.build(this.root);
  }

  // ------------------------------------------------------------------ bars, open cell doors, the gate
  buildBars() {
    const barGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 8);
    const list = [];
    const rails = new Batcher();
    const run = (x0, x1, z, y0, y1, step = 0.13) => {
      for (let x = x0 + step / 2; x < x1; x += step) list.push([x, z, y0, y1]);
      for (const y of [y0 + 0.08, y0 + (y1 - y0) * 0.38, y1 - 0.06]) rails.aabb(x0, y - 0.03, z - 0.035, x1, y + 0.03, z + 0.035, '#59606b');
    };
    for (const w of jailWalls()) {
      if (!w.bars) continue;
      const z = (w.z0 + w.z1) / 2;
      if (w.door) {
        // an open cell door: a barred panel swung out, perpendicular to the bars
        const x = (w.x0 + w.x1) / 2;
        for (let zz = w.z0 + 0.07; zz < w.z1; zz += 0.13) list.push([x, zz, 0.05, 2.35]);
        for (const y of [0.1, 1.1, 2.3]) rails.aabb(x - 0.035, y - 0.03, w.z0, x + 0.035, y + 0.03, w.z1, '#59606b');
        rails.aabb(x - 0.04, 0.05, w.z1 - 0.06, x + 0.04, 2.35, w.z1, '#4b515b');
        continue;
      }
      if (w.gate) {
        run(w.x0, GATE.a, z, 0, H);
        run(GATE.b, w.x1, z, 0, H);
        // the gate itself: a heavier frame, a lock box and a red light
        run(GATE.a, GATE.b, z, 0.02, 2.4, 0.11);
        rails.aabb(GATE.a, 2.4, z - 0.06, GATE.b, H, z + 0.06, '#59606b');
        for (const x of [GATE.a, GATE.b]) rails.aabb(x - 0.06, 0, z - 0.08, x + 0.06, H, z + 0.08, '#454b54');
        rails.aabb(GATE.b - 0.32, 1.0, z - 0.12, GATE.b - 0.08, 1.3, z + 0.12, '#2f343b');
        continue;
      }
      run(w.x0, w.x1, z, 0, H);
      for (const x of [w.x0, w.x1]) rails.aabb(x - 0.05, 0, z - 0.06, x + 0.05, H, z + 0.06, '#4b515b');
    }
    const inst = new THREE.InstancedMesh(barGeo, BAR, list.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
    list.forEach(([x, z, y0, y1], i) => { m4.compose(p.set(x, (y0 + y1) / 2, z), q, s.set(1, y1 - y0, 1)); inst.setMatrixAt(i, m4); });
    inst.castShadow = true;
    inst.receiveShadow = true;
    this.root.add(inst);
    const r = rails.build(PAINTED_METAL);
    this.root.add(r);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), glow('#ff2b2b', 2.2));
    lamp.position.set(GATE.b - 0.2, 1.38, GATE.z - 0.13);
    this.root.add(lamp);
    this.gateLamp = lamp;
  }

  // ------------------------------------------------------------------ furniture
  buildFurniture() {
    const b = new Batcher();        // painted / soft things
    const mb = new Batcher();       // metal things
    const blankets = ['#4a5d43', '#5b4b3a', '#3e4c63', '#5a4352', '#4d4f55', '#605a44'];
    let cell = 0;
    for (const f of jailFurniture()) {
      const { x0, z0, x1, z1, h } = f;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
      switch (f.kind) {
        case 'bunk': {
          mb.aabb(x0, 0.3, z0, x1, 0.36, z1, '#6c737c');
          for (const [x, z] of [[x0 + 0.04, z0 + 0.04], [x1 - 0.04, z0 + 0.04], [x0 + 0.04, z1 - 0.04], [x1 - 0.04, z1 - 0.04]]) mb.aabb(x - 0.03, 0, z - 0.03, x + 0.03, 0.36, z + 0.03, '#5c636b');
          b.aabb(x0 + 0.03, 0.36, z0 + 0.03, x1 - 0.03, 0.52, z1 - 0.03, '#d9d6cc');
          b.aabb(x0 + 0.02, 0.5, z0 + 0.5, x1 - 0.02, 0.555, z1 - 0.05, blankets[cell % blankets.length]);
          b.box(cx, 0.6, z0 + 0.28, w - 0.25, 0.12, 0.36, '#eeeae0');
          // the upper bunk
          mb.aabb(x0, 1.45, z0, x1, 1.51, z1, '#6c737c');
          for (const [x, z] of [[x0 + 0.04, z1 - 0.04], [x1 - 0.04, z1 - 0.04]]) mb.aabb(x - 0.03, 0.36, z - 0.03, x + 0.03, 1.51, z + 0.03, '#5c636b');
          b.aabb(x0 + 0.03, 1.51, z0 + 0.03, x1 - 0.03, 1.66, z1 - 0.03, '#d9d6cc');
          b.box(cx, 1.71, z0 + 0.28, w - 0.25, 0.1, 0.34, '#eeeae0');
          b.aabb(x0 + 0.02, 1.64, z0 + 0.6, x1 - 0.02, 1.7, z1 - 0.3, blankets[(cell + 3) % blankets.length]);
          cell++;
          break;
        }
        case 'toilet':
          mb.aabb(x0 + 0.08, 0, z0 + 0.15, x1 - 0.08, 0.38, z1 - 0.05, '#b9bec4');
          mb.aabb(x0 + 0.04, 0.38, z0 + 0.1, x1 - 0.04, 0.44, z1, '#c8ccd1');
          mb.aabb(x0 + 0.05, 0.38, z0, x1 - 0.05, 0.75, z0 + 0.15, '#b2b7bd');
          break;
        case 'sink':
          mb.aabb(x0, 0.7, z0, x1, 0.88, z1, '#c3c8cd');
          mb.aabb(cx - 0.02, 0.88, z0 + 0.03, cx + 0.02, 1.02, z0 + 0.1, '#9aa0a6');
          b.aabb(x0 + 0.05, 1.25, z0, x1 - 0.05, 1.7, z0 + 0.02, '#a8c1cc');
          break;
        case 'divider':
          b.aabb(x0, 0.15, z0, x1, h, z1, '#c9d2d6');
          break;
        case 'bench':
          mb.aabb(x0, 0.4, z0, x1, h, z1, '#8a6a4a');
          for (const x of [x0 + 0.15, x1 - 0.15]) mb.aabb(x - 0.03, 0, cz - 0.12, x + 0.03, 0.4, cz + 0.12, '#4b515b');
          break;
        case 'table':
          if (f.picnic) {
            b.aabb(x0, 0.7, z0, x1, h, z1, '#7a5638');
            for (const x of [x0 + 0.25, x1 - 0.25]) b.aabb(x - 0.05, 0, cz - 0.3, x + 0.05, 0.7, cz + 0.3, '#5e4128');
          } else {
            mb.aabb(x0, 0.72, z0, x1, h, z1, '#b5bbc2');
            for (const x of [x0 + 0.3, cx, x1 - 0.3]) mb.aabb(x - 0.04, 0, cz - 0.04, x + 0.04, 0.72, cz + 0.04, '#6c737c');
            // trays and cups
            b.box(cx - 0.6, 0.775, cz - 0.15, 0.42, 0.02, 0.3, '#3a6d8c');
            b.box(cx + 0.7, 0.775, cz + 0.12, 0.42, 0.02, 0.3, '#3a6d8c');
            b.box(cx + 0.2, 0.81, cz - 0.2, 0.08, 0.1, 0.08, '#e9ecef');
          }
          break;
        case 'counter':
          b.aabb(x0, 0, z0, x1, h - 0.05, z1, '#6a7480');
          mb.aabb(x0 - 0.04, h - 0.05, z0 - 0.04, x1 + 0.04, h, z1 + 0.04, '#c3c8cd');
          if (d > w) for (let z = z0 + 0.5; z < z1 - 0.4; z += 0.9) mb.box(cx - 0.05, h + 0.05, z, 0.5, 0.1, 0.7, '#d9dde1');
          break;
        case 'vending':
          b.aabb(x0, 0, z0, x1, h, z1, f.color);
          b.aabb(x0 + 0.08, 0.75, z0 - 0.01, x0 + 0.6, h - 0.2, z0 + 0.02, '#1e2a33');
          b.aabb(x0 + 0.66, 0.9, z0 - 0.01, x1 - 0.08, 1.35, z0 + 0.02, '#2b2f36');
          b.aabb(x0 + 0.12, 0.15, z0 - 0.01, x0 + 0.6, 0.45, z0 + 0.02, '#14171b');
          break;
        case 'weightBench':
          mb.aabb(x0, 0.0, z0 + 0.1, x1, 0.4, z0 + 0.2, '#30343a');
          mb.aabb(x0, 0.0, z1 - 0.2, x1, 0.4, z1 - 0.1, '#30343a');
          b.aabb(x0 + 0.05, 0.4, z0, x1 - 0.05, h, z1, '#1f2226');
          for (const x of [x0 - 0.3, x1 + 0.3]) mb.aabb(x - 0.02, 1.0, z0 + 0.25, x + 0.02, 1.35, z0 + 0.35, '#3b3f45');
          mb.aabb(x0 - 0.5, 1.02, z0 + 0.28, x1 + 0.5, 1.06, z0 + 0.32, '#c3c8cd');
          for (const x of [x0 - 0.42, x1 + 0.42]) mb.box(x, 1.04, z0 + 0.3, 0.06, 0.42, 0.42, '#1b1d20');
          break;
        case 'rack':
          for (const z of [z0 + 0.1, z1 - 0.1]) for (const x of [x0 + 0.1, x1 - 0.1]) mb.aabb(x - 0.04, 0, z - 0.04, x + 0.04, h, z + 0.04, '#2f3338');
          mb.aabb(x0 + 0.05, h - 0.06, z0, x1 - 0.05, h, z1, '#2f3338');
          for (let i = 0; i < 4; i++) mb.box(cx, 0.35 + i * 0.4, cz, 0.3, 0.3, 1.4, '#1b1d20');
          break;
        case 'bag':
          b.box(cx, 1.35, cz, 0.42, 1.0, 0.42, '#7a1f22');
          mb.aabb(cx - 0.01, 1.85, cz - 0.01, cx + 0.01, H, cz + 0.01, '#9aa0a6');
          break;
        case 'treadmill':
          b.aabb(x0, 0, z0, x1, h, z1, '#2a2d31');
          b.aabb(x0 + 0.15, h, z0 + 0.2, x1 - 0.15, h + 0.02, z1 - 0.3, '#16181b');
          for (const x of [x0 + 0.05, x1 - 0.1]) mb.aabb(x, h, z1 - 0.3, x + 0.05, 1.3, z1 - 0.22, '#9aa0a6');
          b.aabb(x0, 1.2, z1 - 0.45, x1, 1.35, z1 - 0.2, '#2a2d31');
          break;
        case 'mat':
          b.aabb(x0, 0, z0, x1, 0.04, z1, '#1d4f7a');
          break;
        case 'hoop':
          mb.aabb(x0 + 0.1, 0, z0 + 0.15, x1 - 0.1, 3.3, z1 - 0.15, '#3d434b');
          mb.aabb(x1 - 0.1, 3.05, cz - 0.08, x1 + 0.75, 3.15, cz + 0.08, '#3d434b');
          b.aabb(x1 + 0.7, 2.75, cz - 0.9, x1 + 0.75, 3.8, cz + 0.9, '#f1f3f5');
          b.aabb(x1 + 0.755, 2.95, cz - 0.3, x1 + 0.76, 3.35, cz + 0.3, '#c0392b');
          break;
        case 'desk':
          b.aabb(x0, 0, z0, x1, h - 0.05, z1, '#5b6470');
          b.aabb(x0 - 0.15, h - 0.05, z0, x1 + 0.4, h, z1, '#cfc8b8');
          b.aabb(x1 + 0.1, 0.72, z0 + 0.2, x1 + 0.8, 0.76, z1 - 0.2, '#cfc8b8');
          b.box(x1 + 0.45, 1.0, cz + 0.6, 0.06, 0.32, 0.5, '#15171a');
          b.box(x1 + 0.45, 1.0, cz - 0.7, 0.06, 0.32, 0.5, '#15171a');
          // a chair for the guard
          mb.box(x1 + 0.95, 0.46, cz, 0.45, 0.06, 0.45, '#25282d');
          mb.box(x1 + 1.17, 0.75, cz, 0.05, 0.55, 0.42, '#25282d');
          mb.aabb(x1 + 0.93, 0, cz - 0.02, x1 + 0.97, 0.45, cz + 0.02, '#6c737c');
          break;
        case 'lockers':
          for (let z = z0; z < z1 - 0.01; z += 0.42) {
            mb.aabb(x0, 0, z + 0.01, x1, h, z + 0.41, '#5e7389');
            mb.aabb(x1, 0.9, z + 0.32, x1 + 0.02, 1.15, z + 0.35, '#c3c8cd');
            for (let y = 1.6; y < 1.9; y += 0.06) mb.aabb(x1, y, z + 0.1, x1 + 0.005, y + 0.025, z + 0.3, '#3f4f60');
          }
          break;
        case 'chairs':
          for (let x = x0 + 0.3; x < x1; x += 0.55) {
            mb.box(x, h - 0.03, cz, 0.46, 0.05, 0.44, '#2f6d8f');
            mb.box(x, 0.75, cz + 0.22, 0.46, 0.5, 0.05, '#2f6d8f');
            mb.aabb(x - 0.02, 0, cz - 0.02, x + 0.02, h - 0.05, cz + 0.02, '#6c737c');
          }
          mb.aabb(x0, 0.0, cz - 0.03, x1, 0.04, cz + 0.03, '#6c737c');
          break;
        case 'detector':
          b.aabb(x0, 0, z0, x1, h, z1, '#d9dde1');
          break;
        default:
          b.aabb(x0, 0, z0, x1, h, z1, '#8d8f94');
      }
    }
    // the metal detector's top beam
    b.aabb(9.1, 2.2, 13.0, 10.9, 2.35, 13.6, '#d9dde1');
    const m1 = b.build(VERTEX_TOON); this.root.add(m1);
    const m2 = mb.build(PAINTED_METAL); this.root.add(m2);
    // the vending machine screens and the guard's monitors glow
    for (const x of [5.4, 6.7]) {
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 1.0), glow('#cfe8ff', 0.5));
      sc.position.set(x + 0.34, 1.3, JAIL.midZ - 0.965);
      sc.rotation.y = Math.PI;
      this.root.add(sc);
    }
    for (const dz of [0.6, -0.7]) {
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.28), glow('#7fb0d9', 0.7));
      sc.position.set(14.3 + 0.415, 1.0, 5.8 + dz);
      sc.rotation.y = -Math.PI / 2;
      this.root.add(sc);
    }
  }

  // ------------------------------------------------------------------ signs, doors, the exit, small things
  buildDetails() {
    const b = new Batcher(), mb = new Batcher();
    // door frames on both faces of every doorway
    for (const d of DOORS) {
      const t2 = JAIL.wall / 2 + 0.03;
      if (d.axis === 'x') {
        for (const s of [-1, 1]) {
          const z = d.at + s * t2;
          mb.aabb(d.a - 0.08, 0, z - 0.02, d.a, 2.38, z + 0.02, '#4b5866');
          mb.aabb(d.b, 0, z - 0.02, d.b + 0.08, 2.38, z + 0.02, '#4b5866');
          mb.aabb(d.a - 0.08, 2.3, z - 0.02, d.b + 0.08, 2.38, z + 0.02, '#4b5866');
        }
      } else {
        for (const s of [-1, 1]) {
          const x = d.at + s * t2;
          mb.aabb(x - 0.02, 0, d.a - 0.08, x + 0.02, 2.38, d.a, '#4b5866');
          mb.aabb(x - 0.02, 0, d.b, x + 0.02, 2.38, d.b + 0.08, '#4b5866');
          mb.aabb(x - 0.02, 2.3, d.a - 0.08, x + 0.02, 2.38, d.b + 0.08, '#4b5866');
        }
      }
    }
    // room signs over the doors (on the corridor / canteen side)
    const sign = (key, x, y, z, ry, opts = {}) => {
      const tex = plateTexture(t(key), { w: 512, h: 112, bg: opts.bg || '#24476b', fg: '#ffffff', weight: 700 });
      const m = plate(this.root, tex, opts.w || 1.5, (opts.w || 1.5) * 112 / 512, x, y, z, ry, !!opts.lit);
      this.signs.push({ mesh: m, key, opts });
    };
    const zf = (at, s) => at + s * (JAIL.wall / 2 + 0.02);
    sign('jsign.showers', 12.1, 2.7, zf(JAIL.barsZ, 1), 0);
    sign('jsign.gym', -11.9, 2.7, zf(JAIL.corridorZ, -1), Math.PI);
    sign('jsign.canteen', 2.4, 2.7, zf(JAIL.corridorZ, -1), Math.PI);
    sign('jsign.yard', -2.1, 2.7, zf(JAIL.midZ, -1), Math.PI);
    sign('jsign.exitWay', 10, 2.7, zf(JAIL.midZ, -1), Math.PI);
    sign('jsign.cells', -4.4, 3.1, zf(JAIL.corridorZ, -1), Math.PI, { w: 2.2 });
    // cell numbers above the doors
    for (let k = 0; k < JAIL.cells; k++) {
      const [cx] = cellCenter(k);
      const tex = plateTexture(`A${k + 1}`, { w: 256, h: 128, bg: '#e9e6dc', fg: '#1d2733', weight: 800 });
      plate(this.root, tex, 0.5, 0.25, cx + 1.0, 2.9, JAIL.barsZ + 0.12, 0);
    }
    // the gate: staff only sign, and the exit beyond it
    {
      const tex = plateTexture(t('jsign.staff'), { w: 512, h: 128, bg: '#b3261e', fg: '#ffffff', weight: 800 });
      const m = plate(this.root, tex, 1.3, 0.325, (GATE.a + GATE.b) / 2, 2.75, GATE.z - 0.1, Math.PI);
      this.signs.push({ mesh: m, key: 'jsign.staff', opts: { bg: '#b3261e' } });
    }
    {
      const tex = plateTexture(t('jsign.exit'), { w: 512, h: 160, bg: '#0f7a43', fg: '#ffffff', weight: 800, arrow: 'right' });
      const m = plate(this.root, tex, 1.2, 0.375, (EXIT_DOOR.a + EXIT_DOOR.b) / 2, 2.85, EXIT_DOOR.z - 0.15, Math.PI, true);
      this.signs.push({ mesh: m, key: 'jsign.exit', opts: { bg: '#0f7a43', lit: true, arrow: 'right' } });
    }
    // the exit door: double door with frosted glass and daylight behind it
    const ex = EXIT_DOOR, ez = ex.z - JAIL.wall / 2;
    mb.aabb(ex.a - 0.1, 0, ez - 0.06, ex.b + 0.1, 2.5, ez, '#3b4450');
    const doorGlass = new THREE.Mesh(new THREE.PlaneGeometry(ex.b - ex.a - 0.3, 1.9), new THREE.MeshStandardMaterial({ color: '#dfeaf2', emissive: '#e8f2ff', emissiveIntensity: 1.1, roughness: 0.2 }));
    doorGlass.position.set((ex.a + ex.b) / 2, 1.25, ez - 0.07);
    doorGlass.rotation.y = Math.PI;
    this.root.add(doorGlass);
    mb.aabb((ex.a + ex.b) / 2 - 0.03, 0.1, ez - 0.09, (ex.a + ex.b) / 2 + 0.03, 2.4, ez - 0.06, '#2c333c');
    for (const x of [(ex.a + ex.b) / 2 - 0.12, (ex.a + ex.b) / 2 + 0.12]) mb.aabb(x - 0.015, 0.95, ez - 0.14, x + 0.015, 1.35, ez - 0.1, '#c3c8cd');
    // station name on the wall behind the desk
    {
      const tex = plateTexture(t('jsign.station'), { w: 1024, h: 140, bg: null, fg: '#1d2733', weight: 800 });
      const m = plate(this.root, tex, 4.2, 0.575, JAIL.maxX - JAIL.wall / 2 - 0.02, 2.75, 5.8, -Math.PI / 2);
      m.material.transparent = true;
      this.signs.push({ mesh: m, key: 'jsign.station', opts: { bg: null, fg: '#1d2733', w: 4.2, big: true } });
    }
    // canteen: meal hours board and a TV
    {
      const tex = plateTexture(t('jsign.hours'), { w: 768, h: 110, bg: '#2e3a45', fg: '#f1f3f5', weight: 600 });
      const m = plate(this.root, tex, 2.4, 0.344, 9.0, 2.5, JAIL.corridorZ + JAIL.wall / 2 + 0.02, 0);
      this.signs.push({ mesh: m, key: 'jsign.hours', opts: { bg: '#2e3a45', w: 2.4, wide: true } });
    }
    b.aabb(-6.0, 1.9, JAIL.corridorZ + 0.13, -4.4, 2.8, JAIL.corridorZ + 0.2, '#111317');
    const tv = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.8), glow('#5f86a8', 0.55));
    tv.position.set(-5.2, 2.35, JAIL.corridorZ + 0.205);
    this.root.add(tv);
    // ceiling details: light strips are added in buildLights; here: a CCTV camera in each room, pipes in the corridor
    for (const [x, z, ry] of [[-16.6, -13.2, -0.7], [16.6, -13.2, 0.7], [-6.6, -9.6, -0.6], [16.6, 0.6, 2.4], [-16.6, -9.6, -0.6], [3.4, 1.4, -2.2]]) {
      mb.box(x, H - 0.2, z, 0.12, 0.12, 0.3, '#e9ecef', ry);
      mb.box(x, H - 0.08, z, 0.05, 0.16, 0.05, '#9aa0a6');
    }
    for (const z of [-11.6, -11.9]) mb.aabb(JAIL.minX, H - 0.3, z - 0.05, JAIL.maxX, H - 0.2, z + 0.05, '#7d8692');
    // small barred windows high up in each cell (daylight comes in)
    for (let k = 0; k < JAIL.cells; k++) {
      const [cx] = cellCenter(k);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.42), new THREE.MeshStandardMaterial({ color: '#cfe3f5', emissive: '#dcecff', emissiveIntensity: 1.2 }));
      win.position.set(cx, 2.85, JAIL.minZ + JAIL.wall / 2 + 0.01);
      this.root.add(win);
      for (let i = 0; i < 5; i++) mb.aabb(cx - 0.4 + i * 0.2 - 0.012, 2.64, JAIL.minZ + 0.13, cx - 0.4 + i * 0.2 + 0.012, 3.06, JAIL.minZ + 0.16, '#59606b');
    }
    // yard: painted court lines, razor wire coils on the walls, a drain
    const yard = ROOMS.find((r) => r.id === 'yard');
    const line = '#e8e4d6';
    b.aabb(yard.x0 + 0.5, 0.002, 4.0, yard.x0 + 0.56, 0.008, 13.0, line);
    b.aabb(yard.x0 + 0.5, 0.002, 4.0, yard.x0 + 6.5, 0.008, 4.06, line);
    b.aabb(yard.x0 + 0.5, 0.002, 12.94, yard.x0 + 6.5, 0.008, 13.0, line);
    b.aabb(yard.x0 + 6.44, 0.002, 4.0, yard.x0 + 6.5, 0.008, 13.0, line);
    b.aabb(yard.x0 + 0.5, 0.002, 6.9, yard.x0 + 3.6, 0.008, 6.96, line);
    b.aabb(yard.x0 + 0.5, 0.002, 10.04, yard.x0 + 3.6, 0.008, 10.1, line);
    b.aabb(yard.x0 + 3.54, 0.002, 6.9, yard.x0 + 3.6, 0.008, 10.1, line);
    mb.aabb(-8.3, 0.001, 8.3, -7.7, 0.012, 8.9, '#3a3d42');
    const coil = new THREE.TorusGeometry(0.22, 0.012, 4, 14);
    const coils = new THREE.InstancedMesh(coil, STEEL, 400);
    let n = 0;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
    const wire = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), steps = Math.floor(len / 0.2);
      const ry = Math.atan2(x1 - x0, z1 - z0);
      for (let i = 0; i <= steps && n < 400; i++) {
        const k = i / steps;
        e.set(0, ry, 0.25 * Math.sin(i * 1.7)); q.setFromEuler(e);
        m4.compose(pos.set(x0 + (x1 - x0) * k, JAIL.yardH + 0.22, z0 + (z1 - z0) * k), q, one);
        coils.setMatrixAt(n++, m4);
      }
    };
    wire(yard.x0, yard.z1, yard.x1, yard.z1);
    wire(yard.x0, yard.z0, yard.x0, yard.z1);
    wire(yard.x1, yard.z0, yard.x1, yard.z1);
    coils.count = n;
    this.root.add(coils);
    // posts holding the wire
    for (let x = yard.x0; x <= yard.x1; x += 2.5) mb.aabb(x - 0.03, JAIL.yardH, yard.z1 - 0.03, x + 0.03, JAIL.yardH + 0.5, yard.z1 + 0.03, '#59606b');
    for (let z = yard.z0; z <= yard.z1; z += 2.5) {
      mb.aabb(yard.x0 - 0.03, JAIL.yardH, z - 0.03, yard.x0 + 0.03, JAIL.yardH + 0.5, z + 0.03, '#59606b');
      mb.aabb(yard.x1 - 0.03, JAIL.yardH, z - 0.03, yard.x1 + 0.03, JAIL.yardH + 0.5, z + 0.03, '#59606b');
    }
    // fire extinguishers, a clock, notice board in the corridor
    for (const [x, z] of [[-16.75, -11.0], [16.75, -1.0], [16.75, 12.0]]) mb.box(x, 0.6, z, 0.16, 0.5, 0.16, '#b3261e');
    b.aabb(-1.0, 1.4, JAIL.corridorZ - JAIL.wall / 2 - 0.03, 0.6, 2.4, JAIL.corridorZ - JAIL.wall / 2, '#a57c52');
    for (let i = 0; i < 6; i++) b.box(-0.8 + (i % 3) * 0.5, 2.05 - Math.floor(i / 3) * 0.45, JAIL.corridorZ - JAIL.wall / 2 - 0.035, 0.32, 0.36, 0.005, ['#f1f3f5', '#fff4c2', '#e3f2ff'][i % 3]);
    const clock = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.05, 24), new THREE.MeshStandardMaterial({ color: '#f5f5f0', roughness: 0.4 }));
    clock.rotation.x = Math.PI / 2;
    clock.position.set(9.0, 3.05, JAIL.corridorZ + JAIL.wall / 2 + 0.03);
    this.root.add(clock);
    // shower heads
    for (const x of [10.0, 12.4, 14.8]) { mb.box(x, 2.2, JAIL.minZ + 0.25, 0.06, 0.06, 0.25, '#c3c8cd'); mb.box(x, 2.15, JAIL.minZ + 0.36, 0.14, 0.04, 0.14, '#c3c8cd'); }
    this.root.add(b.build(VERTEX_TOON));
    this.root.add(mb.build(PAINTED_METAL));
  }

  // ------------------------------------------------------------------ light
  buildLights() {
    // fluorescent strips on every covered ceiling
    const strip = new THREE.BoxGeometry(1.25, 0.05, 0.22);
    const lampMat = glow('#f4f8ff', 2.0);
    const pos = [];
    for (const r of ROOMS) {
      if (r.open) continue;
      const nx = Math.max(1, Math.round((r.x1 - r.x0) / 4.2)), nz = Math.max(1, Math.round((r.z1 - r.z0) / 4.4));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) pos.push([r.x0 + (i + 0.5) * (r.x1 - r.x0) / nx, r.z0 + (j + 0.5) * (r.z1 - r.z0) / nz]);
    }
    const inst = new THREE.InstancedMesh(strip, lampMat, pos.length);
    const m4 = new THREE.Matrix4();
    pos.forEach(([x, z], i) => { m4.makeTranslation(x, H - 0.03, z); inst.setMatrixAt(i, m4); });
    this.root.add(inst);
    // a few real lights (no shadows): corridor, canteen, gym, reception, beyond the gate
    const add = (x, z, i = 9, d = 14, c = '#eef4ff') => { const l = new THREE.PointLight(c, i, d, 1.6); l.position.set(x, H - 0.5, z); this.root.add(l); };
    add(-9, -11.8); add(8, -11.8);
    add(0, -5); add(10, -5);
    add(-12, -4.5);
    add(9, 5, 9, 13, '#fff3e0');
    add(10, 13.2, 6, 9);
  }

  // ------------------------------------------------------------------ inmates and guards (decoration)
  buildPeople() {
    this.people = [];
    const put = (app, kind, x, z, ry, mode, extra = {}) => {
      const ch = new Character(app, { kind });
      ch.root.position.set(x, 0, z);
      ch.root.rotation.y = ry;
      this.root.add(ch.root);
      const p = { ch, mode, x, z, ry, t: Math.random() * 3, ...extra };
      if (mode === 'sit') ch.root.position.y = (extra.seat || 0.45) - ch.sitHip;
      this.people.push(p);
      return p;
    };
    put(npcAppearance(4242, 'police'), 'police', 15.2, 5.8, -Math.PI / 2, 'sit', { seat: 0.49 });
    put(npcAppearance(5151, 'police'), 'police', -14, -11.8, Math.PI / 2, 'patrol', { path: [[-14, -11.8], [14, -11.8]], speed: 1.25 });
    put(inmateApp(11), 'npc', -1.7, -7.61, 0, 'sit');
    put(inmateApp(12), 'npc', 5.3, -1.79, Math.PI, 'sit');
    put(inmateApp(13), 'npc', 3.7, -1.79, Math.PI, 'sit');
    put(inmateApp(14), 'npc', -10.1, -7.3, Math.PI, 'bag');
    put(inmateApp(15), 'npc', -10, 4, 0, 'patrol', { path: [[-10, 4], [-2, 4], [-2, 14], [-10, 14]], speed: 1.1 });
    put(inmateApp(16), 'npc', -13.8, 8.5, -Math.PI / 2, 'hoops');
    put(inmateApp(17), 'npc', 1.0, 15.45, Math.PI, 'sit');
  }

  /** Small boxes around the walking people, so the player bumps into them. */
  peopleBoxes() {
    const out = [];
    for (const p of this.people) {
      if (p.mode === 'sit') continue;
      const { x, z } = p.ch.root.position;
      out.push({ x0: x - 0.25, z0: z - 0.25, x1: x + 0.25, z1: z + 0.25, h: 1.8 });
    }
    return out;
  }

  /** Redraws the signs in the current language. */
  refreshLabels() {
    for (const s of this.signs) {
      const o = s.opts;
      const tex = o.big ? plateTexture(t(s.key), { w: 1024, h: 140, bg: null, fg: o.fg, weight: 800 })
        : o.wide ? plateTexture(t(s.key), { w: 768, h: 110, bg: o.bg, fg: '#f1f3f5', weight: 600 })
          : plateTexture(t(s.key), { w: 512, h: o.arrow ? 160 : o.bg === '#b3261e' ? 128 : 112, bg: o.bg || '#24476b', fg: '#ffffff', weight: o.bg === '#b3261e' || o.arrow ? 800 : 700, arrow: o.arrow || null });
      const m = s.mesh.material;
      m.map?.dispose();
      m.map = tex;
      if (m.emissiveMap) m.emissiveMap = tex;
      m.needsUpdate = true;
    }
  }

  update(dt) {
    for (const p of this.people) {
      p.t += dt;
      const ch = p.ch;
      if (p.mode === 'patrol') {
        const [tx, tz] = p.path[p.i ?? (p.i = 1)];
        const dx = tx - ch.root.position.x, dz = tz - ch.root.position.z, d = Math.hypot(dx, dz);
        if (d < 0.2) { p.i = (p.i + 1) % p.path.length; p.wait = 1.5 + Math.random() * 2; }
        if (p.wait > 0) { p.wait -= dt; ch.update(dt, ANIM.idle); continue; }
        const want = Math.atan2(dx, dz);
        let da = want - ch.root.rotation.y;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        ch.root.rotation.y += da * Math.min(1, dt * 6);
        if (Math.abs(da) < 0.6) { ch.root.position.x += (dx / d) * p.speed * dt; ch.root.position.z += (dz / d) * p.speed * dt; }
        ch.update(dt, ANIM.walk, p.speed);
      } else if (p.mode === 'sit') ch.update(dt, ANIM.sit);
      else if (p.mode === 'bag') ch.update(dt, (p.t % 1.4) < 0.45 ? ANIM.swing : ANIM.idle);
      else if (p.mode === 'hoops') ch.update(dt, (p.t % 4) < 0.7 ? ANIM.cheer : ANIM.idle);
      else ch.update(dt, ANIM.idle);
    }
    if (this.gateLamp) this.gateLamp.material.emissiveIntensity = 1.6 + Math.sin(performance.now() / 300) * 0.6;
  }
}
