// Geometry batching: thousands of boxes become one vertex-coloured mesh (a handful of draw calls for the whole city).
import * as THREE from 'three';
import { VERTEX_TOON } from './materials.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const UNIT_QUAD = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).toNonIndexed();
const m4 = new THREE.Matrix4();
const m3 = new THREE.Matrix3();
const q = new THREE.Quaternion();
const eul = new THREE.Euler();
const vp = new THREE.Vector3();
const vs = new THREE.Vector3();
const col = new THREE.Color();

export class Batcher {
  constructor() { this.p = []; this.n = []; this.c = []; }

  get count() { return this.p.length / 3; }

  addGeometry(geo, matrix, color) {
    const pos = geo.attributes.position.array;
    const nor = geo.attributes.normal.array;
    m3.getNormalMatrix(matrix);
    const e = matrix.elements, ne = m3.elements;
    const c = color && color.isColor ? color : col.set(color);
    const { p, n } = this;
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const a = nor[i], b = nor[i + 1], d = nor[i + 2];
      const nx = ne[0] * a + ne[3] * b + ne[6] * d, ny = ne[1] * a + ne[4] * b + ne[7] * d, nz = ne[2] * a + ne[5] * b + ne[8] * d;
      const l = Math.hypot(nx, ny, nz) || 1;
      n.push(nx / l, ny / l, nz / l);
      this.c.push(c.r, c.g, c.b);
    }
  }

  /** Box by centre. */
  box(x, y, z, w, h, d, color, ry = 0, rx = 0, rz = 0) {
    eul.set(rx, ry, rz);
    q.setFromEuler(eul);
    m4.compose(vp.set(x, y, z), q, vs.set(w, h, d));
    this.addGeometry(UNIT_BOX, m4, color);
  }

  /** Box standing on y0. */
  boxB(x, y0, z, w, h, d, color, ry = 0) { this.box(x, y0 + h / 2, z, w, h, d, color, ry); }

  /** Axis-aligned box from min/max corners. */
  aabb(x0, y0, z0, x1, y1, z1, color) { this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, color); }

  quad(x, y, z, w, d, color, ry = 0) {
    eul.set(0, ry, 0);
    q.setFromEuler(eul);
    m4.compose(vp.set(x, y, z), q, vs.set(w, 1, d));
    this.addGeometry(UNIT_QUAD, m4, color);
  }

  /** Gable roof: a rotated, squashed box whose top half sticks out of the walls. Long axis along x when alongX. */
  gable(cx, yTop, cz, w, d, rise, color, alongX = true) {
    const span = alongX ? d : w, len = alongX ? w : d;
    const side = span / Math.SQRT2;
    const r = new THREE.Matrix4().makeRotationX(Math.PI / 4);
    const s1 = new THREE.Matrix4().makeScale(len, side, side);
    const s2 = new THREE.Matrix4().makeScale(1, (rise * 2) / span, 1);
    const rotY = new THREE.Matrix4().makeRotationY(alongX ? 0 : Math.PI / 2);
    const t = new THREE.Matrix4().makeTranslation(cx, yTop, cz);
    const m = t.multiply(rotY).multiply(s2).multiply(r).multiply(s1);
    this.addGeometry(UNIT_BOX, m, color);
  }

  build(material, { cast = true, receive = true } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const mesh = new THREE.Mesh(g, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    return mesh;
  }
}

/** Collects instances of one geometry/material and builds an InstancedMesh. */
export class Instancer {
  constructor(geometry, material, { colors = false } = {}) {
    this.geometry = geometry;
    this.material = material;
    this.mats = [];
    this.cols = colors ? [] : null;
  }
  add(x, y, z, ry = 0, sx = 1, sy = sx, sz = sx, color = null) {
    eul.set(0, ry, 0);
    q.setFromEuler(eul);
    this.mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.clone(), new THREE.Vector3(sx, sy, sz)));
    if (this.cols) this.cols.push(new THREE.Color(color || '#ffffff'));
  }
  build({ cast = true, receive = true } = {}) {
    const m = new THREE.InstancedMesh(this.geometry, this.material, Math.max(1, this.mats.length));
    this.mats.forEach((mat, i) => m.setMatrixAt(i, mat));
    if (this.cols) this.cols.forEach((c, i) => m.setColorAt(i, c));
    m.count = this.mats.length;
    m.castShadow = cast;
    m.receiveShadow = receive;
    m.computeBoundingSphere();
    return m;
  }
}

/**
 * Merges every plain toon mesh of a group into one vertex-coloured mesh (one draw call).
 * Emissive, transparent, textured or "keep" meshes stay separate. Returns a new group.
 */
export function compactGroup(src, { keep = [], cast = true } = {}) {
  const keepSet = new Set(keep);
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const rel = new THREE.Matrix4();
  const b = new Batcher();
  const others = [];
  const isPlain = (m) => m.isMeshToonMaterial && !m.transparent && !m.map && m.side !== THREE.DoubleSide
    && !(m.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0);
  const skip = new Set();
  src.traverse((o) => { if (keepSet.has(o)) o.traverse((c) => skip.add(c)); });
  src.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return;
    if (!isPlain(o.material) || o.isInstancedMesh) { others.push(o); return; }
    const g = o.geometry.index ? nonIndexed(o.geometry) : o.geometry;
    rel.multiplyMatrices(inv, o.matrixWorld);
    b.addGeometry(g, rel, o.material.color);
  });
  const out = new THREE.Group();
  out.position.copy(src.position); out.quaternion.copy(src.quaternion); out.scale.copy(src.scale);
  if (b.count) {
    const mesh = b.build(VERTEX_MAT(), { cast });
    mesh.geometry.userData.owned = true;
    out.add(mesh);
  }
  for (const o of others) {
    if (skip.has(o)) continue;
    const c = o.clone(false);
    rel.multiplyMatrices(inv, o.matrixWorld);
    rel.decompose(c.position, c.quaternion, c.scale);
    out.add(c);
  }
  for (const k of keep) {
    if (!k) continue;
    rel.multiplyMatrices(inv, k.parent.matrixWorld);
    const holder = new THREE.Group();
    rel.decompose(holder.position, holder.quaternion, holder.scale);
    holder.add(k);
    out.add(holder);
  }
  out.userData = { ...src.userData };
  return out;
}

const niCache = new WeakMap();
function nonIndexed(g) {
  let n = niCache.get(g);
  if (!n) { n = g.toNonIndexed(); niCache.set(g, n); }
  return n;
}

const VERTEX_MAT = () => VERTEX_TOON;
