// Geometry batching: thousands of boxes become one vertex-coloured mesh (a handful of draw calls for the whole city).
import * as THREE from 'three';
import { VERTEX_TOON, FACADE } from './materials.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
const UNIT_QUAD = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).toNonIndexed();
const m4 = new THREE.Matrix4();
const m3 = new THREE.Matrix3();
const q = new THREE.Quaternion();
const eul = new THREE.Euler();
const vp = new THREE.Vector3();
const vs = new THREE.Vector3();
const col = new THREE.Color();
const col2 = new THREE.Color();
/** A colour scaled by f (darker below 1). */
function mixC(c, f) { return col2.set(c).multiplyScalar(f); }

export class Batcher {
  constructor() { this.p = []; this.n = []; this.c = []; this.s = []; this.surf = 0; }

  /** Surface kind (see SURF in materials.js) given to everything added next; the facade material draws it. */
  tag(surf = 0) { this.surf = surf; return this; }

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
      this.s.push(this.surf);
    }
  }

  /**
   * A flat convex polygon with one normal. The winding is fixed up so the face looks along `out`
   * (any vector pointing roughly outwards), so callers never have to think about vertex order.
   */
  poly(pts, color, out = null) {
    const c = color && color.isColor ? color : col.set(color);
    const a = pts[0], b = pts[1], d = pts[2];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    let list = pts;
    if (out && nx * out[0] + ny * out[1] + nz * out[2] < 0) { list = pts.slice().reverse(); nx = -nx; ny = -ny; nz = -nz; }
    for (let i = 1; i < list.length - 1; i++) {
      for (const v of [list[0], list[i], list[i + 1]]) {
        this.p.push(v[0], v[1], v[2]);
        this.n.push(nx, ny, nz);
        this.c.push(c.r, c.g, c.b);
        this.s.push(this.surf);
      }
    }
  }

  /**
   * A pitched roof on walls that end at yWall over x0..x1 / z0..z1: two (gable) or four (hip) slopes with
   * a real thickness, eaves that overhang, fascia boards, soffits, a ridge, and for a gable roof the
   * triangular end walls in the wall colour. Ridge along x when alongX.
   */
  roof(kind, x0, z0, x1, z1, yWall, rise, { color, wall, trim = '#ece6da', alongX = true, eave = 0.45, verge = 0.3, thick = 0.16, roofSurf = 0, wallSurf = 0 } = {}) {
    // local frame: a runs along the ridge, b across it; P() maps back to world space
    const P = alongX ? (a, y, b) => [a, y, b] : (a, y, b) => [b, y, a];
    const O = P; // directions swap axes the same way
    const [a0, a1, b0, b1] = alongX ? [x0, x1, z0, z1] : [z0, z1, x0, x1];
    const bc = (b0 + b1) / 2, hs = (b1 - b0) / 2, k = rise / hs;
    const keep = this.surf;
    if (kind === 'hip') {
      const e = eave;
      const yT = yWall + thick - e * k, yB = yWall - e * k, yR = yWall + thick + rise;
      const half = Math.max(0, (a1 - a0) / 2 - hs), ac = (a0 + a1) / 2;
      const r0 = ac - half, r1 = ac + half;
      const A0 = a0 - e, A1 = a1 + e, B0 = b0 - e, B1 = b1 + e;
      this.surf = roofSurf;
      this.poly([P(A0, yT, B0), P(A1, yT, B0), P(r1, yR, bc), P(r0, yR, bc)], color, O(0, 1, -1));
      this.poly([P(A1, yT, B1), P(A0, yT, B1), P(r0, yR, bc), P(r1, yR, bc)], color, O(0, 1, 1));
      this.poly([P(A0, yT, B1), P(A0, yT, B0), P(r0, yR, bc)], color, O(-1, 1, 0));
      this.poly([P(A1, yT, B0), P(A1, yT, B1), P(r1, yR, bc)], color, O(1, 1, 0));
      this.surf = 0;
      // fascia all round and a flat soffit under the overhang
      this.poly([P(A0, yB, B0), P(A1, yB, B0), P(A1, yT, B0), P(A0, yT, B0)], trim, O(0, 0, -1));
      this.poly([P(A0, yB, B1), P(A1, yB, B1), P(A1, yT, B1), P(A0, yT, B1)], trim, O(0, 0, 1));
      this.poly([P(A0, yB, B0), P(A0, yB, B1), P(A0, yT, B1), P(A0, yT, B0)], trim, O(-1, 0, 0));
      this.poly([P(A1, yB, B0), P(A1, yB, B1), P(A1, yT, B1), P(A1, yT, B0)], trim, O(1, 0, 0));
      this.poly([P(A0, yB, B0), P(A1, yB, B0), P(A1, yB, B1), P(A0, yB, B1)], trim, [0, -1, 0]);
      if (half > 0.05) { this.surf = roofSurf; this.box(...P(ac, yR + 0.03, bc), ...(alongX ? [half * 2, 0.1, 0.2] : [0.2, 0.1, half * 2]), mixC(color, 0.82)); }
      this.surf = keep;
      return;
    }
    const A0 = a0 - verge, A1 = a1 + verge;
    const yT = yWall + thick - eave * k, yB = yWall - eave * k, yRT = yWall + thick + rise, yRB = yWall + rise;
    for (const sd of [-1, 1]) {
      const be = sd < 0 ? b0 - eave : b1 + eave;
      this.surf = roofSurf;
      this.poly([P(A0, yT, be), P(A1, yT, be), P(A1, yRT, bc), P(A0, yRT, bc)], color, O(0, 1, sd));
      this.surf = 0;
      this.poly([P(A0, yB, be), P(A1, yB, be), P(A1, yRB, bc), P(A0, yRB, bc)], trim, O(0, -1, -sd));
      this.poly([P(A0, yB, be), P(A1, yB, be), P(A1, yT, be), P(A0, yT, be)], trim, O(0, 0, sd));
      for (const [ae, sa] of [[A0, -1], [A1, 1]]) this.poly([P(ae, yT, be), P(ae, yRT, bc), P(ae, yRB, bc), P(ae, yB, be)], trim, O(sa, 0, 0));
    }
    // gable end walls
    this.surf = wallSurf;
    for (const [ae, sa] of [[a0, -1], [a1, 1]]) this.poly([P(ae, yWall, b0), P(ae, yWall, b1), P(ae, yWall + rise, bc)], wall, O(sa, 0, 0));
    this.surf = roofSurf;
    this.box(...P((a0 + a1) / 2, yRT + 0.03, bc), ...(alongX ? [A1 - A0, 0.1, 0.22] : [0.22, 0.1, A1 - A0]), mixC(color, 0.82));
    this.surf = keep;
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

  build(material, { cast = true, receive = true } = {}) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.s.some((v) => v)) g.setAttribute('surf', new THREE.Uint8BufferAttribute(this.s, 1));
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
  const isPlain = (m) => m.userData?.plain && !m.transparent && !m.map && m.side !== THREE.DoubleSide
    && !(m.emissive && m.emissiveIntensity > 0 && (m.emissive.r + m.emissive.g + m.emissive.b) > 0);
  const skip = new Set();
  src.traverse((o) => { if (keepSet.has(o)) o.traverse((c) => skip.add(c)); });
  src.traverse((o) => {
    if (!o.isMesh || skip.has(o)) return;
    if (!isPlain(o.material) || o.isInstancedMesh) { others.push(o); return; }
    const g = o.geometry.index ? nonIndexed(o.geometry) : o.geometry;
    rel.multiplyMatrices(inv, o.matrixWorld);
    b.tag(o.material.userData.surf || 0);
    b.addGeometry(g, rel, o.material.color);
  });
  const out = new THREE.Group();
  out.position.copy(src.position); out.quaternion.copy(src.quaternion); out.scale.copy(src.scale);
  if (b.count) {
    const mesh = b.build(b.s.some((v) => v) ? FACADE : VERTEX_MAT(), { cast });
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
