// People: one smooth skinned mesh per person (a real skeleton, so elbows, knees and hips bend instead of
// stiff pieces swinging), human proportions, clothes painted into the vertex colours, and procedural
// animation: a walk / jog / sprint whose stride follows the real speed with the feet planted by IK (no
// sliding), weight shifts while standing, jumps that push off, tuck and land, sitting, working, cheering...
import * as THREE from 'three';
import { COSMETICS, DEFAULT_APPEARANCE } from '../config.js';
import { Rng, damp, clamp, lerp } from '../util.js';
import { CLOTH, patchCloth } from './surfaces.js';

export const ANIM = { idle: 0, walk: 1, run: 2, sit: 3, interact: 4, escorted: 5, air: 6, cheer: 7, stunned: 8, grabbed: 9, swing: 10, carry: 11 };

// ---------------------------------------------------------------------------------------------- skeleton
const ROOT = 0, HIPS = 1, SPINE = 2, CHEST = 3, NECK = 4, HEAD = 5, EYES = 6, CAPE = 7;
const UARM = [8, 11], FARM = [9, 12], HAND = [10, 13], THIGH = [14, 17], SHIN = [15, 18], FOOT = [16, 19];
const NBONES = 20;
// side 0 is the character's right (x < 0: it faces +z), side 1 the left
const SX = [-1, 1];

// rest pose in metres, standing on y = 0, facing +z, arms hanging
const P = {
  hips: 0.97, spine: 1.08, chest: 1.25, neck: 1.47, head: 1.56, eyes: 1.676,
  shX: 0.192, shY: 1.43, elY: 1.14, wrY: 0.885,
  hipX: 0.098, hipY: 0.915, kneeY: 0.5, ankleY: 0.085,
};
const L1 = P.hipY - P.kneeY, L2 = P.kneeY - P.ankleY;
const SIT_HIP = 0.46; // the seat is this far above the feet (see sitHip)
const LOD_FAR = 16;   // metres from the camera where people switch to their lighter mesh

// ---------------------------------------------------------------------------------------------- mesh data
const tmpC = new THREE.Color();
/** A colour that also says what it is made of (CLOTH: the surface shader draws the weave, grain or strands). */
class KColor extends THREE.Color {
  clone() { const c = new KColor(this.r, this.g, this.b); c.k = this.k; return c; }
}
const col = (hex, f = 1) => { const c = new KColor(hex); if (f !== 1) c.multiplyScalar(f); return c; };
const mix = (a, b, t) => a.clone().lerp(b, t);
/** Marks what a colour is made of; parts without a mark take the kind the builder set (md.k). */
const tag = (c, k) => { c.k = CLOTH[k]; return c; };

class MeshData {
  /** lod scales how many segments every part gets (1: close up; about 0.4 for people far away). */
  constructor(lod = 1) {
    this.lod = lod;
    this.pos = []; this.col = []; this.si = []; this.sw = [];
    this.idx = [[], []]; // material groups: 0 cloth/skin/hair, 1 metal (gold, chrome)
    this.soft = []; // [first vertex, end vertex, below y]: underside normals turned towards horizontal
    this.kind = []; // surface kind per vertex (CLOTH)
    this.k = 0;     // the kind for colours that carry none
  }
  seg(n, min = 4) { return Math.max(min, Math.round(n * this.lod)); }
  vert(x, y, z, c, w) {
    const i = this.pos.length / 3;
    this.pos.push(x, y, z);
    this.col.push(c.r, c.g, c.b);
    this.kind.push(c.k ?? this.k);
    if (typeof w === 'number') { this.si.push(w, 0, 0, 0); this.sw.push(1, 0, 0, 0); } else {
      let t = 0;
      for (const [, wt] of w) t += wt;
      for (let k = 0; k < 4; k++) {
        const e = w[k];
        this.si.push(e ? e[0] : 0); this.sw.push(e ? e[1] / t : 0);
      }
    }
    return i;
  }
  begin() { this.mark = [this.idx[0].length, this.idx[1].length]; }
  /** Flips the part's triangles if they face towards ref (every part is built inside out or not, we don't care). */
  end(ref) {
    const p = this.pos;
    let s = 0;
    for (let g = 0; g < 2; g++) {
      const I = this.idx[g];
      for (let i = this.mark[g]; i < I.length; i += 3) {
        const a = I[i] * 3, b = I[i + 1] * 3, c = I[i + 2] * 3;
        const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
        const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const cx = (p[a] + p[b] + p[c]) / 3 - ref.x, cy = (p[a + 1] + p[b + 1] + p[c + 1]) / 3 - ref.y, cz = (p[a + 2] + p[b + 2] + p[c + 2]) / 3 - ref.z;
        s += nx * cx + ny * cy + nz * cz;
      }
    }
    if (s >= 0) return;
    for (let g = 0; g < 2; g++) {
      const I = this.idx[g];
      for (let i = this.mark[g]; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setAttribute('cloth', new THREE.Float32BufferAttribute(this.kind, 1));
    const all = this.idx[0].concat(this.idx[1]);
    g.setIndex(all);
    g.addGroup(0, this.idx[0].length, 0);
    if (this.idx[1].length) g.addGroup(this.idx[0].length, this.idx[1].length, 1);
    g.computeVertexNormals();
    const N = g.attributes.normal.array;
    for (const [i0, i1, yMax] of this.soft) {
      for (let i = i0; i < i1; i++) {
        if (this.pos[i * 3 + 1] > yMax || N[i * 3 + 1] > -0.04) continue;
        N[i * 3 + 1] = -0.04;
        const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
        N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l;
      }
    }
    return g;
  }
}

const spow = (v, e) => Math.sign(v) * Math.abs(v) ** e;
const _v = new THREE.Vector3();

/**
 * A closed tube through horizontal rings (bottom to top). A ring with r = 0 is a pole (one vertex).
 * ring: { y, rx, zf, zb, cx, cz, w, c }  (zf / zb: depth in front / behind; c: colour or fn(theta, y, x, z))
 * opts: n segments around, pw superellipse power, m4 transform (applied after building), sx mirror,
 *       g material group, ref point inside (for the facing check).
 */
function tube(md, rings, o = {}) {
  if (md.lod < 0.5) rings = rings.filter((r) => !r.cut); // far away a soft colour edge is as good as a sharp one
  const n = md.seg(o.n || 16, 5), pw = o.pw || 2, g = o.g || 0, sx = o.sx || 1, m4 = o.m4 || null;
  md.begin();
  const rows = [];
  for (const r of rings) {
    const cx = r.cx || 0, cz = r.cz || 0;
    const put = (x, y, z, th) => {
      _v.set(x, y, z);
      if (m4) _v.applyMatrix4(m4);
      const c = typeof r.c === 'function' ? r.c(th, _v.y, _v.x, _v.z) : r.c;
      return md.vert(_v.x * sx, _v.y, _v.z, c, r.w);
    };
    if (!r.rx) { rows.push([put(cx, r.y, cz, 0)]); continue; }
    const row = [];
    const e = 2 / pw;
    for (let j = 0; j < n; j++) {
      const th = (j / n) * Math.PI * 2, s = Math.sin(th), c = Math.cos(th);
      const x = cx + r.rx * spow(s, e), z = cz + (c >= 0 ? r.zf : r.zb) * spow(c, e);
      row.push(put(x, r.y, z, th));
    }
    rows.push(row);
  }
  const I = md.idx[g];
  for (let k = 0; k < rows.length - 1; k++) {
    const A = rows[k], B = rows[k + 1];
    if (A.length === 1 && B.length === 1) continue;
    if (A.length === 1) { for (let j = 0; j < n; j++) I.push(A[0], B[(j + 1) % n], B[j]); continue; }
    if (B.length === 1) { for (let j = 0; j < n; j++) I.push(A[j], A[(j + 1) % n], B[0]); continue; }
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]);
    }
  }
  if (o.closeRows) {
    const A = rows[rows.length - 1], B = rows[0];
    for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]); }
  }
  const ref = o.ref || centroidOf(rings, m4);
  md.end(new THREE.Vector3(ref.x * sx, ref.y, ref.z));
}

function centroidOf(rings, m4) {
  let x = 0, y = 0, z = 0;
  for (const r of rings) { x += r.cx || 0; y += r.y; z += r.cz || 0; }
  const v = new THREE.Vector3(x / rings.length, y / rings.length, z / rings.length);
  return m4 ? v.applyMatrix4(m4) : v;
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
function xform(x, y, z, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ');
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e), _s.set(1, 1, 1));
}

/** An ellipsoid (pw > 2 rounds it towards a box) centred on the origin of m4. */
function ellipsoid(md, rx, ry, rz, c, w, o = {}) {
  const m = md.seg(o.m || 8, 3), rings = [];
  for (let i = 0; i <= m; i++) {
    const a = Math.PI * (1 - i / m); // bottom to top
    const sa = Math.sin(a), ca = Math.cos(a);
    const k = i === 0 || i === m ? 0 : spow(sa, 2 / (o.pw || 2));
    rings.push({ y: -ry * spow(ca, 2 / (o.pwy || o.pw || 2)), rx: rx * k, zf: rz * k, zb: rz * k, w, c });
  }
  tube(md, rings, { n: o.n || 12, pw: o.pw || 2, m4: o.m4, sx: o.sx, g: o.g, ref: o.m4 ? new THREE.Vector3().applyMatrix4(o.m4) : new THREE.Vector3() });
}

/** A pipe (round section) along a list of points. */
function pipe(md, pts, r, c, w, o = {}) {
  const n = md.seg(o.n || 8, 4), rings = [];
  if (md.lod < 0.6 && pts.length > 6) pts = pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1);
  // build rings in a local frame per point by hand (the tube helper only does horizontal rings)
  const g = o.g || 0, sx = o.sx || 1;
  md.begin();
  const rows = [];
  const up = new THREE.Vector3(0, 1, 0), t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)];
    t.set(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    a.copy(Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up).cross(t).normalize();
    b.copy(t).cross(a).normalize();
    const rr = typeof r === 'function' ? r(i / (pts.length - 1)) : r;
    const ww = typeof w === 'function' ? w(i / (pts.length - 1)) : w;
    const row = [];
    for (let j = 0; j < n; j++) {
      const th = (j / n) * Math.PI * 2;
      const x = pts[i][0] + (a.x * Math.cos(th) + b.x * Math.sin(th)) * rr;
      const y = pts[i][1] + (a.y * Math.cos(th) + b.y * Math.sin(th)) * rr;
      const z = pts[i][2] + (a.z * Math.cos(th) + b.z * Math.sin(th)) * rr;
      row.push(md.vert(x * sx, y, z, c, ww));
    }
    rows.push(row);
  }
  const I = md.idx[g];
  for (let k = 0; k < rows.length - 1; k++) {
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      I.push(rows[k][j], rows[k][j1], rows[k + 1][j1], rows[k][j], rows[k + 1][j1], rows[k + 1][j]);
    }
  }
  // round caps
  for (const [row, p] of [[rows[0], pts[0]], [rows[rows.length - 1], pts[pts.length - 1]]]) {
    const ci = md.vert(p[0] * sx, p[1], p[2], c, typeof w === 'function' ? w(row === rows[0] ? 0 : 1) : w);
    for (let j = 0; j < n; j++) I.push(row[j], row[(j + 1) % n], ci);
  }
  // facing: each segment away from its own axis point
  orientPipe(md, g, rows, pts, sx);
  void rings;
}

function orientPipe(md, g, rows, pts, sx) {
  // a pipe can loop around (a necklace), so check one quad against its own axis point
  const I = md.idx[g], p = md.pos;
  const k = 0, j = 0;
  const a = rows[k][j] * 3, b = rows[k][(j + 1) % rows[k].length] * 3, c = rows[k + 1][(j + 1) % rows[k].length] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const ax = pts[0][0] * sx, ay = pts[0][1], az = pts[0][2];
  const s = nx * (p[a] - ax) + ny * (p[a + 1] - ay) + nz * (p[a + 2] - az);
  if (s >= 0) return;
  for (let i = md.mark[g]; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
}

// ---------------------------------------------------------------------------------------------- the head
// Rings of the head (y, half width, depth in front, depth behind, z of the centre): chin to crown.
const HEADR = [
  [1.546, 0, 0, 0, 0.046],
  [1.553, 0.032, 0.02, 0.02, 0.05],
  [1.568, 0.058, 0.036, 0.042, 0.04],
  [1.59, 0.073, 0.06, 0.07, 0.024],
  [1.615, 0.082, 0.084, 0.09, 0.01],
  [1.645, 0.086, 0.097, 0.098, 0.004],
  [1.675, 0.088, 0.098, 0.105, 0],
  [1.705, 0.088, 0.094, 0.11, -0.004],
  [1.74, 0.082, 0.084, 0.108, -0.008],
  [1.77, 0.068, 0.066, 0.092, -0.01],
  [1.792, 0.045, 0.042, 0.064, -0.012],
  [1.805, 0.018, 0.016, 0.028, -0.012],
  [1.809, 0, 0, 0, -0.012],
];
const HEAD_TOP = 1.809;

/** The head's outline at height y (interpolated between its rings). */
function headRing(y) {
  const H = HEADR;
  if (y <= H[1][0]) return H[1];
  for (let i = 1; i < H.length - 2; i++) {
    const a = H[i], b = H[i + 1];
    if (y <= b[0]) {
      const t = (y - a[0]) / (b[0] - a[0]);
      return [y, lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t), lerp(a[4], b[4], t)];
    }
  }
  return H[H.length - 2];
}

/**
 * A shell over the head (hair, a hat, a beard): the head's own shape blown up by `inflate`, from a bottom edge
 * that can go round the head (front higher than the back) up to the crown, or up to `top`.
 * bottom(theta) -> y; inflate(t, theta) -> metres; th0..th1 limits it to part of the way round (a beard).
 */
function headShell(md, { bottom, top = null, inflate, c, n = 28, rows = 9, th0 = null, th1 = null, w = HEAD, g = 0 }) {
  n = md.seg(n, 8); rows = md.seg(rows, 3);
  md.begin();
  const wrap = th0 == null;
  const cols = wrap ? n : n + 1;
  const grid = [];
  const toTop = top == null;
  const yTop = toTop ? HEADR[HEADR.length - 2][0] : null;
  for (let k = 0; k <= rows; k++) {
    const row = [];
    for (let j = 0; j < cols; j++) {
      const th = wrap ? (j / n) * Math.PI * 2 : lerp(th0, th1, j / n);
      const yb = bottom(th), ye = toTop ? yTop : top(th);
      const t = k / rows;
      const y = lerp(yb, ye, t);
      const [, rx, zf, zb, cz] = headRing(y);
      const inf = inflate(t, th);
      const s = Math.sin(th), co = Math.cos(th);
      const x = (rx + inf) * s, z = cz + (co >= 0 ? zf + inf : zb + inf) * co;
      const cc = typeof c === 'function' ? c(t, th, y) : c;
      row.push(md.vert(x, y + (toTop ? inf * t * t * 0.6 : 0), z, cc, w));
    }
    grid.push(row);
  }
  const I = md.idx[g];
  for (let k = 0; k < rows; k++) {
    for (let j = 0; j < (wrap ? n : n); j++) {
      const j1 = wrap ? (j + 1) % n : j + 1;
      const A = grid[k], B = grid[k + 1];
      I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]);
    }
  }
  if (toTop) {
    const last = grid[rows];
    const inf = inflate(1, 0);
    const pole = md.vert(0, HEAD_TOP + inf * 0.9, HEADR[HEADR.length - 1][4], typeof c === 'function' ? c(1, 0, HEAD_TOP) : c, w);
    for (let j = 0; j < n; j++) I.push(last[j], last[(j + 1) % n], pole);
  }
  md.end(new THREE.Vector3(0, 1.66, -0.005));
}

// ---------------------------------------------------------------------------------------------- the body
/** Body shape: build (height, girth, belly) and a few clothing facts used by every part. */
function bodyBuild(app, kind) {
  if (kind === 'player' || kind === 'driver') return { h: kind === 'driver' ? 1.08 : 1, g: kind === 'driver' ? 1.14 : 1, belly: kind === 'driver' ? 0.02 : 0, fem: app.bottom === 'skirt' ? 1 : 0 };
  let hsh = 7;
  const s = JSON.stringify(app) + kind;
  for (let i = 0; i < s.length; i++) hsh = (hsh * 31 + s.charCodeAt(i)) | 0;
  const r = new Rng(hsh);
  const fem = app.bottom === 'skirt' ? 1 : 0;
  return {
    h: kind === 'police' ? r.float(0.99, 1.05) : r.float(0.93, 1.05) - fem * 0.03,
    g: kind === 'police' ? r.float(1.0, 1.1) : r.float(0.92, 1.12),
    belly: r.chance(0.25) ? r.float(0.01, 0.035) : 0,
    fem,
  };
}

/**
 * The appearance palette is the bright, yellowish one of emoji; real skin is redder and less saturated
 * (hue about 20 degrees). Done in sRGB, where those numbers mean what they look like.
 */
function skinTone(hex) {
  const c = tag(new KColor(hex), 'skin'), hsl = {};
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const h = hsl.h + (0.056 - hsl.h) * 0.7;
  c.setHSL(h, hsl.s * (hsl.l > 0.8 ? 0.78 : 0.7), hsl.l * (hsl.l > 0.8 ? 0.91 : 0.96), THREE.SRGBColorSpace);
  return c;
}

/** What each top and bottom is made of. */
function topKind(a, kind) {
  if (kind === 'police') return 'twill';
  return { tshirt: 'jersey', tank: 'jersey', hoodie: 'fleece', jacket: 'nylon', suit: 'wool', tux: 'wool' }[a.top] || 'jersey';
}
function bottomKind(a, kind) {
  if (a.top === 'suit' || a.top === 'tux') return 'wool';
  if (kind === 'police' || a.bottom === 'skirt') return 'twill';
  // blue or near-black trousers read as jeans
  const c = new THREE.Color(a.bottomColor), hsl = {};
  c.getHSL(hsl, THREE.SRGBColorSpace);
  const blue = hsl.h > 0.53 && hsl.h < 0.72 && hsl.s > 0.18 && hsl.l < 0.6;
  return blue || hsl.l < 0.16 ? 'denim' : 'twill';
}

const SLEEVES = { tshirt: 'short', tank: 'none', hoodie: 'long', jacket: 'long', suit: 'long', tux: 'long' };
const HEM = { tshirt: 0.975, tank: 0.99, hoodie: 0.95, jacket: 0.9, suit: 0.875, tux: 0.875 };

// ---- weights and rings
const wlist = (w) => (typeof w === 'number' ? [[w, 1]] : w);
function wmix(a, b, t) {
  const m = new Map();
  for (const [bn, x] of wlist(a)) m.set(bn, (m.get(bn) || 0) + x * (1 - t));
  for (const [bn, x] of wlist(b)) m.set(bn, (m.get(bn) || 0) + x * t);
  const arr = [...m.entries()].filter(([, x]) => x > 1e-4).sort((p, q) => q[1] - p[1]).slice(0, 4);
  return arr.length === 1 ? arr[0][0] : arr;
}
function lerpRing(a, b, t) {
  return {
    ...a, y: lerp(a.y, b.y, t), rx: lerp(a.rx, b.rx, t), zf: lerp(a.zf, b.zf, t), zb: lerp(a.zb, b.zb, t),
    cx: lerp(a.cx || 0, b.cx || 0, t), cz: lerp(a.cz || 0, b.cz || 0, t), w: wmix(a.w, b.w, t), cut: false,
  };
}
/** Extra rings 3 mm apart around each height, so a colour changes there sharply (a hem, a cuff). */
function cutRings(rings, ys, gap = 0.003) {
  const out = rings.slice();
  for (const y of ys) {
    for (const yy of [y - gap / 2, y + gap / 2]) {
      const i = out.findIndex((r) => r.y > yy);
      if (i <= 0) continue;
      const a = out[i - 1], b = out[i];
      if (yy - a.y < 2e-4 || b.y - yy < 2e-4) continue;
      out.splice(i, 0, { ...lerpRing(a, b, (yy - a.y) / (b.y - a.y)), cut: true });
    }
  }
  return out;
}
/** The ring of a tube at height y. */
function ringAt(rows, y) {
  if (y <= rows[0].y) return rows[0];
  for (let i = 0; i < rows.length - 1; i++) if (y <= rows[i + 1].y) return lerpRing(rows[i], rows[i + 1], (y - rows[i].y) / (rows[i + 1].y - rows[i].y));
  return rows[rows.length - 1];
}
/** How far forward (or, side -1, back) the torso's surface is at (x, y). */
function frontZ(rows, x, y, pw = 2.3, side = 1) {
  const r = ringAt(rows, y);
  if (!r.rx) return r.cz || 0;
  const u = Math.min(0.995, Math.abs(x - (r.cx || 0)) / r.rx);
  return (r.cz || 0) + side * (side > 0 ? r.zf : r.zb) * (1 - u ** pw) ** (1 / pw);
}
/** A patch lying on the front of the torso between x0(y) and x1(y): a shirt front, a pocket, a tie. */
function panel(md, rows, { y0, y1, x0, x1, off = 0.0025, c, n = 6, m = 8 }) {
  n = md.seg(n, 1); m = md.seg(m, 2);
  md.begin();
  const grid = [];
  for (let k = 0; k <= m; k++) {
    const y = lerp(y0, y1, k / m), row = [];
    const w = ringAt(rows, y).w;
    for (let j = 0; j <= n; j++) {
      const x = lerp(x0(y), x1(y), j / n);
      row.push(md.vert(x, y, frontZ(rows, x, y) + off, typeof c === 'function' ? c(x, y) : c, w));
    }
    grid.push(row);
  }
  const I = md.idx[0];
  for (let k = 0; k < m; k++) for (let j = 0; j < n; j++) I.push(grid[k][j], grid[k][j + 1], grid[k + 1][j + 1], grid[k][j], grid[k + 1][j + 1], grid[k + 1][j]);
  md.end(new THREE.Vector3((x0((y0 + y1) / 2) + x1((y0 + y1) / 2)) / 2, (y0 + y1) / 2, 0));
}

/** The torso's rings. Under a short top the front of the hips sits behind the thighs (they come out of it at the
 *  groin crease); a jacket hangs over them instead. */
function torsoRows(B, longTop = false) {
  const g = B.g, fem = B.fem, f = longTop ? 1 : 0;
  const T = [
    // y, half width, front, back, weights
    [0.835, 0, 0, 0, HIPS],
    [0.855, 0.08, 0.05 + f * 0.01, 0.07, HIPS],
    [0.885, 0.14, 0.076 + f * 0.014, 0.104, HIPS],
    [0.925, 0.168 + fem * 0.01, 0.092 + f * 0.012, 0.12 + fem * 0.006, HIPS],
    [0.97, 0.172 + fem * 0.008, 0.1, 0.118, HIPS],
    [1.015, 0.163, 0.096 + B.belly * 0.7, 0.104, [[HIPS, 0.7], [SPINE, 0.3]]],
    [1.06, 0.152 - fem * 0.01, 0.094 + B.belly, 0.095, [[HIPS, 0.3], [SPINE, 0.7]]],
    [1.11, 0.15 - fem * 0.006, 0.097 + B.belly * 0.9, 0.093, SPINE],
    [1.16, 0.156, 0.104 + B.belly * 0.5, 0.096, [[SPINE, 0.6], [CHEST, 0.4]]],
    [1.22, 0.168 - fem * 0.008, 0.114 + fem * 0.01, 0.1, [[SPINE, 0.2], [CHEST, 0.8]]],
    [1.29, 0.178 - fem * 0.012, 0.121 + fem * 0.014, 0.103, CHEST],
    [1.36, 0.183 - fem * 0.014, 0.117 + fem * 0.006, 0.104, CHEST],
    [1.42, 0.186 - fem * 0.014, 0.104, 0.1, CHEST],
    [1.455, 0.171 - fem * 0.012, 0.09, 0.09, CHEST],
    [1.485, 0.138 - fem * 0.008, 0.072, 0.078, [[CHEST, 0.8], [NECK, 0.2]]],
    [1.51, 0.098, 0.06, 0.066, [[CHEST, 0.6], [NECK, 0.4]]],
    [1.53, 0.062, 0.054, 0.058, [[CHEST, 0.3], [NECK, 0.7]]],
    [1.538, 0, 0, 0, NECK],
  ];
  return T.map(([y, rx, zf, zb, w]) => ({ y, rx: rx * g, zf: zf * g, zb: zb * g, w }));
}

function buildBody(md, a, kind, B) {
  const skin = skinTone(a.skin);
  const top = tag(col(a.top === 'tux' ? '#1d1d24' : a.topColor), topKind(a, kind));
  const topDark = top.clone().multiplyScalar(0.78);
  const bottom = tag(col(a.bottomColor), bottomKind(a, kind));
  const shirt = tag(col('#f2f2ef'), 'jersey');
  md.k = CLOTH.jersey;
  const sleeve = SLEEVES[a.top] || 'short';
  const hem = HEM[a.top] || 0.97;
  const g = B.g, gl = 1 + (g - 1) * 0.6, fem = B.fem;

  // ---- torso: hips to the base of the neck
  const rows = torsoRows(B, hem < 0.93);
  const torsoColor = (th, y, x) => {
    const ax = Math.abs(x), front = Math.cos(th) > 0;
    if (y < hem) return bottom;
    if (a.top === 'hoodie' && y < hem + 0.035) return topDark; // ribbed hem
    if (a.top === 'tank' && y > 1.33 && (y > 1.405 || Math.abs(Math.sin(th)) > 0.87)) return skin; // straps: below
    if (a.top === 'tshirt' && y > 1.502) return topDark; // crew collar
    return top;
  };
  const cuts = [hem];
  if (a.top === 'hoodie') cuts.push(hem + 0.035);
  if (a.top === 'tshirt') cuts.push(1.502);
  if (a.top === 'tank') cuts.push(1.33, 1.405);
  if (kind === 'police') cuts.push(0.985, 1.035);
  const BELT = tag(col('#161616'), 'leather');
  const policeTorso = (th, y, x) => (y > 0.985 && y < 1.035 ? BELT : torsoColor(th, y, x));
  const v0 = md.pos.length / 3;
  tube(md, cutRings(rows, cuts.sort((p, q) => p - q)).map((r) => ({ ...r, c: kind === 'police' ? policeTorso : torsoColor })), { n: 40, pw: 2.3 });
  md.soft.push([v0, md.pos.length / 3, 0.95]);

  // shirt fronts, lapels and ties, pockets: real pieces lying on the torso, so their edges stay sharp
  if (a.top === 'suit' || a.top === 'tux') {
    const vw = (y) => 0.072 * g * clamp((y - 1.13) / (1.478 - 1.13), 0, 1);
    panel(md, rows, { y0: 1.13, y1: 1.478, x0: (y) => -vw(y), x1: vw, c: shirt, n: 6, m: 10 });
    const lap = a.top === 'tux' ? tag(col('#2a2a33'), 'nylon') : topDark; // satin facings on a tux
    for (const sx of [-1, 1]) {
      const inner = (y) => sx * vw(y), outer = (y) => sx * (vw(y) + lerp(0.012, 0.03, clamp((y - 1.13) / 0.35, 0, 1)));
      panel(md, rows, { y0: 1.13, y1: 1.478, x0: sx < 0 ? outer : inner, x1: sx < 0 ? inner : outer, off: 0.004, c: lap, n: 2, m: 10 });
    }
    if (a.top === 'suit') {
      const tw = (y) => (y > 1.44 ? 0.012 : y > 1.19 ? lerp(0.018, 0.0085, (y - 1.19) / 0.25) : 0.018 * clamp((y - 1.155) / 0.035, 0, 1));
      panel(md, rows, { y0: 1.155, y1: 1.465, x0: (y) => -tw(y), x1: tw, off: 0.0065, c: tag(col('#8e1b25'), 'nylon'), n: 2, m: 10 });
    } else {
      const k = tag(col('#0d0d10'), 'nylon');
      for (const sx of [-1, 1]) ellipsoid(md, 0.02, 0.012, 0.006, k, CHEST, { m4: xform(0.017, 1.455, frontZ(rows, 0.017, 1.455) + 0.008, 0, 0, 0.25), sx, n: 8, m: 5 });
      ellipsoid(md, 0.006, 0.007, 0.006, k, CHEST, { m4: xform(0, 1.455, frontZ(rows, 0, 1.455) + 0.01), n: 6, m: 4 });
    }
  }
  if (a.top === 'tank') {
    // straps over the shoulders, front to back
    const x = 0.074 * g;
    let yTop = 1.45;
    while (yTop < 1.537 && ringAt(rows, yTop + 0.002).rx > x) yTop += 0.002;
    const ctl = [
      ...[1.398, 1.43, 1.47].map((y) => new THREE.Vector3(x, y, frontZ(rows, x, y) + 0.003)),
      new THREE.Vector3(x, yTop + 0.004, ringAt(rows, yTop).cz || 0),
      ...[1.47, 1.4].map((y) => new THREE.Vector3(x, y, frontZ(rows, x, y, 2.3, -1) - 0.003)),
    ];
    const pts = new THREE.CatmullRomCurve3(ctl, false, 'centripetal').getPoints(16).map((v) => [v.x, v.y, v.z]);
    for (const sx of [-1, 1]) pipe(md, pts, 0.0065, top, CHEST, { n: 6, sx });
  }
  if (a.top === 'jacket') panel(md, rows, { y0: hem + 0.002, y1: 1.478, x0: () => -0.0045, x1: () => 0.0045, off: 0.002, c: topDark, n: 1, m: 12 });
  if (a.top === 'hoodie') {
    const pw = (y) => lerp(0.108, 0.086, (y - 1.0) / 0.14) * g;
    panel(md, rows, { y0: 1.0, y1: 1.14, x0: (y) => -pw(y), x1: pw, off: 0.004, c: top.clone().multiplyScalar(0.9), n: 8, m: 4 });
    const str = tag(col('#efefea'), 'twill');
    for (const sx of [-1, 1]) {
      const z0 = frontZ(rows, 0.032, 1.47), z1 = frontZ(rows, 0.036, 1.37);
      pipe(md, [[0.032, 1.475, z0 + 0.01], [0.034, 1.42, (z0 + z1) / 2 + 0.01], [0.036, 1.37, z1 + 0.008]], 0.0032, str, CHEST, { sx, n: 5 });
    }
  }
  if (kind === 'police') {
    ellipsoid(md, 0.016, 0.02, 0.004, col('#e8c25a'), CHEST, { m4: xform(0.085 * g, 1.345, frontZ(rows, 0.085 * g, 1.345) + 0.003), n: 8, m: 5, g: 1 });
    ellipsoid(md, 0.012, 0.009, 0.004, col('#d9d9d9'), [[HIPS, 1]], { m4: xform(0, 1.01, frontZ(rows, 0, 1.01) + 0.006), n: 8, m: 4, g: 1 }); // buckle
  }

  // ---- neck
  const collarY = 1.515;
  const neckC = a.top === 'tux' || a.top === 'suit' ? (y) => (y < collarY ? shirt : skin) : () => skin;
  const neck = [
    { y: 1.47, rx: 0, zf: 0, zb: 0, cz: -0.005, w: CHEST },
    { y: 1.48, rx: 0.059, zf: 0.057, zb: 0.061, cz: -0.006, w: [[CHEST, 0.5], [NECK, 0.5]] },
    { y: 1.53, rx: 0.055, zf: 0.053, zb: 0.058, cz: -0.006, w: NECK },
    { y: 1.575, rx: 0.052, zf: 0.05, zb: 0.055, cz: -0.004, w: [[NECK, 0.4], [HEAD, 0.6]] },
    { y: 1.61, rx: 0.042, zf: 0.042, zb: 0.047, cz: 0, w: HEAD },
    { y: 1.62, rx: 0, zf: 0, zb: 0, w: HEAD },
  ];
  tube(md, cutRings(neck, a.top === 'tux' || a.top === 'suit' ? [collarY] : []).map((r) => ({ ...r, c: (th, y) => neckC(y) })), { n: 16 });

  // ---- arms: shoulder to wrist in one piece (the elbow bends inside the skin)
  const shX = P.shX * (1 - fem * 0.05);
  const AR = [
    [1.472, 0, 0, [[CHEST, 0.6], [UARM[1], 0.4]]],
    [1.464, 0.028, 0.032, [[CHEST, 0.6], [UARM[1], 0.4]]],
    [1.447, 0.045, 0.049, [[CHEST, 0.3], [UARM[1], 0.7]]],
    [1.422, 0.052, 0.053, UARM[1]],
    [1.38, 0.052, 0.05, UARM[1]],
    [1.32, 0.047, 0.046, UARM[1]],
    [1.25, 0.044, 0.044, UARM[1]],
    [1.19, 0.04, 0.041, UARM[1]],
    [1.155, 0.038, 0.039, [[UARM[1], 0.65], [FARM[1], 0.35]]],
    [1.128, 0.038, 0.039, [[UARM[1], 0.35], [FARM[1], 0.65]]],
    [1.1, 0.04, 0.042, FARM[1]],
    [1.04, 0.039, 0.04, FARM[1]],
    [0.97, 0.033, 0.033, FARM[1]],
    [0.915, 0.027, 0.026, [[FARM[1], 0.85], [HAND[1], 0.15]]],
    [0.892, 0.025, 0.024, [[FARM[1], 0.5], [HAND[1], 0.5]]],
    [0.882, 0, 0, HAND[1]],
  ];
  const sideW = (w, s) => (typeof w === 'number' ? swapSide(w, s) : w.map(([bn, x]) => [swapSide(bn, s), x]));
  for (let s = 0; s < 2; s++) {
    const armColor = (th, y) => {
      if (sleeve === 'long') {
        if ((a.top === 'suit' || a.top === 'tux') && y < 0.915) return shirt; // shirt cuff
        if (y < 0.93) return a.top === 'hoodie' ? topDark : top;
        return top;
      }
      return skin;
    };
    const loose = sleeve === 'long' ? 0.006 : 0;
    const thin = 1 - fem * 0.08;
    const arm = AR.map(([y, rx, rz, w]) => {
      const add = rx && y < 1.43 && y > 0.9 ? loose : 0;
      return { y, rx: rx ? (rx * gl + add) * thin : 0, zf: rz ? (rz * gl + add) * thin : 0, zb: rz ? (rz * gl + add) * thin : 0, cx: shX, w: sideW(w, s) };
    }).sort((p, q) => p.y - q.y);
    const armCuts = sleeve === 'long' ? (a.top === 'suit' || a.top === 'tux' ? [0.915, 0.93] : [0.93]) : [];
    tube(md, cutRings(arm, armCuts).map((r) => ({ ...r, c: armColor })), { n: 14, sx: SX[s] });
    if (sleeve === 'short') {
      // the sleeve stands off the arm a little, with a hem
      const sl = arm.filter((r) => r.y >= 1.3 && r.rx).map((r) => ({ ...r, rx: r.rx + 0.007, zf: r.zf + 0.007, zb: r.zb + 0.007 }));
      const ring0 = ringAt(arm, 1.285);
      const rowsS = [
        { ...ring0, y: 1.282, rx: 0, zf: 0, zb: 0 },
        { ...ring0, y: 1.284, rx: ring0.rx + 0.007, zf: ring0.zf + 0.007, zb: ring0.zb + 0.007 },
        ...sl,
        { ...arm[arm.length - 1], rx: 0, zf: 0, zb: 0, y: 1.474 },
      ];
      tube(md, cutRings(rowsS, [1.298]).map((r) => ({ ...r, c: (th, y) => (y < 1.298 ? topDark : top) })), { n: 14, sx: SX[s] });
    }
    buildHand(md, s, skin, a, kind, shX);
  }

  // ---- legs: hip to ankle; trousers hang straighter than a bare leg
  const pants = a.bottom === 'pants';
  const shorts = a.bottom === 'shorts';
  const sock = tag(col(lum(a.shoes) < 0.3 ? '#2a2a2e' : '#f1f1ee'), 'knit');
  for (let s = 0; s < 2; s++) {
    const Th = THIGH[s], Sh = SHIN[s], Ft = FOOT[s];
    const legColor = (th, y) => {
      if (pants) return y < 0.12 ? bottom.clone().multiplyScalar(0.85) : bottom;
      if (y < 0.135) return sock;
      if (shorts) return y > 0.6 ? bottom : skin;
      return y > 0.86 ? bottom : skin; // skirt: shorts underneath
    };
    const LG = pants ? [
      [1.035, 0, 0, 0, [[HIPS, 0.7], [Th, 0.3]]],
      [1.02, 0.045, 0.05, 0.05, [[HIPS, 0.7], [Th, 0.3]]],
      [0.995, 0.066, 0.078, 0.08, [[HIPS, 0.55], [Th, 0.45]]],
      [0.955, 0.077, 0.077, 0.084, [[HIPS, 0.3], [Th, 0.7]]],
      [0.9, 0.083, 0.091, 0.088, Th],
      [0.82, 0.078, 0.084, 0.082, Th],
      [0.72, 0.07, 0.072, 0.073, Th],
      [0.62, 0.062, 0.064, 0.066, Th],
      [0.545, 0.057, 0.059, 0.062, [[Th, 0.8], [Sh, 0.2]]],
      [0.505, 0.056, 0.058, 0.061, [[Th, 0.5], [Sh, 0.5]]],
      [0.465, 0.056, 0.058, 0.061, [[Th, 0.2], [Sh, 0.8]]],
      [0.36, 0.056, 0.058, 0.063, Sh],
      [0.24, 0.054, 0.057, 0.06, Sh],
      [0.14, 0.053, 0.058, 0.058, [[Sh, 0.85], [Ft, 0.15]]],
      [0.1, 0.053, 0.06, 0.058, [[Sh, 0.6], [Ft, 0.4]]],
      [0.095, 0, 0, 0, [[Sh, 0.5], [Ft, 0.5]]],
    ] : [
      [1.035, 0, 0, 0, [[HIPS, 0.7], [Th, 0.3]]],
      [1.02, 0.045, 0.05, 0.05, [[HIPS, 0.7], [Th, 0.3]]],
      [0.995, 0.066, 0.078, 0.08, [[HIPS, 0.55], [Th, 0.45]]],
      [0.955, 0.075, 0.076, 0.082, [[HIPS, 0.3], [Th, 0.7]]],
      [0.9, 0.08, 0.088, 0.086, Th],
      [0.82, 0.076, 0.081, 0.08, Th],
      [0.72, 0.068, 0.07, 0.071, Th],
      [0.62, 0.059, 0.061, 0.062, Th],
      [0.545, 0.051, 0.053, 0.055, [[Th, 0.8], [Sh, 0.2]]],
      [0.505, 0.049, 0.053, 0.053, [[Th, 0.5], [Sh, 0.5]]],
      [0.465, 0.049, 0.05, 0.054, [[Th, 0.2], [Sh, 0.8]]],
      [0.4, 0.051, 0.05, 0.06, Sh],
      [0.33, 0.05, 0.049, 0.062, Sh],
      [0.24, 0.042, 0.044, 0.048, Sh],
      [0.16, 0.035, 0.036, 0.037, Sh],
      [0.11, 0.033, 0.034, 0.034, [[Sh, 0.8], [Ft, 0.2]]],
      [0.088, 0.032, 0.033, 0.033, [[Sh, 0.5], [Ft, 0.5]]],
      [0.075, 0, 0, 0, Ft],
    ];
    const leg = LG.map(([y, rx, zf, zb, w]) => ({ y, rx: rx * gl * (1 + fem * 0.03), zf: zf * gl, zb: zb * gl, cx: P.hipX, w })).sort((p, q) => p.y - q.y);
    const legCuts = pants ? [0.12] : shorts ? [0.135, 0.6] : [0.135, 0.86];
    tube(md, cutRings(leg, legCuts).map((r) => ({ ...r, c: legColor })), { n: 14, sx: SX[s] });
    if (shorts) {
      const dark = bottom.clone().multiplyScalar(0.82);
      tube(md, cutRings([
        { y: 0.6, rx: 0, zf: 0, zb: 0, w: Th },
        { y: 0.602, rx: 0.068 * gl, zf: 0.07 * gl, zb: 0.071 * gl, w: Th },
        { y: 0.62, rx: 0.07 * gl, zf: 0.072 * gl, zb: 0.073 * gl, w: Th },
        { y: 0.75, rx: 0.08 * gl, zf: 0.082 * gl, zb: 0.083 * gl, w: Th },
        { y: 0.88, rx: 0.084 * gl, zf: 0.087 * gl, zb: 0.09 * gl, w: Th },
        { y: 0.93, rx: 0, zf: 0, zb: 0, w: Th },
      ], [0.615]).map((r) => ({ ...r, cx: P.hipX, c: (th, y) => (y < 0.615 ? dark : bottom) })), { n: 14, sx: SX[s] });
    }
    buildShoe(md, s, a);
  }
  if (a.bottom === 'skirt') {
    const mixw = (k) => [[HIPS, 1 - k], [THIGH[0], k / 2], [THIGH[1], k / 2]];
    tube(md, cutRings([
      { y: 0.6, rx: 0, zf: 0, zb: 0, w: mixw(0.4) },
      { y: 0.602, rx: 0.205 * g, zf: 0.17 * g, zb: 0.18 * g, w: mixw(0.4) },
      { y: 0.63, rx: 0.205 * g, zf: 0.17 * g, zb: 0.18 * g, w: mixw(0.36) },
      { y: 0.78, rx: 0.19 * g, zf: 0.145 * g, zb: 0.155 * g, w: mixw(0.22) },
      { y: 0.93, rx: 0.178 * g, zf: 0.112 * g, zb: 0.128 * g, w: mixw(0.05) },
      { y: 1.03, rx: 0.165 * g, zf: (0.1 + B.belly * 0.7) * g, zb: 0.108 * g, w: [[HIPS, 0.7], [SPINE, 0.3]] },
      { y: 1.035, rx: 0, zf: 0, zb: 0, w: HIPS },
    ], [0.625]).map((r) => ({ ...r, c: (th, y) => (y < 0.625 ? bottom.clone().multiplyScalar(0.85) : bottom) })), { n: 28, pw: 2.2 });
  }
  return rows;
}

/** The arm tables are written for the left side: the same bone on the right. */
function swapSide(bn, s) {
  if (s === 1) return bn;
  const i = [UARM[1], FARM[1], HAND[1]].indexOf(bn);
  return i < 0 ? bn : [UARM[0], FARM[0], HAND[0]][i];
}

const lum = (hex) => { const c = new THREE.Color(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; };

function buildHand(md, s, skin, a, kind, shX = P.shX) {
  const Hd = HAND[s], sx = SX[s];
  const wx = shX, wy = P.wrY;
  // palm (thin across, wide front to back), fingers curled in towards the thigh, thumb forward
  ellipsoid(md, 0.0155, 0.049, 0.04, skin, Hd, { m4: xform(wx - 0.002, wy - 0.045, 0.004, 0, 0, -0.06), sx, pw: 2.4, n: 12, m: 8 });
  ellipsoid(md, 0.0125, 0.045, 0.035, skin, Hd, { m4: xform(wx - 0.012, wy - 0.108, 0.008, 0.1, 0, -0.24), sx, pw: 2.2, n: 12, m: 8 });
  ellipsoid(md, 0.0105, 0.027, 0.0105, skin, Hd, { m4: xform(wx - 0.011, wy - 0.052, 0.038, 0.45, 0, -0.12), sx, n: 8, m: 6 });
  if (kind === 'boss' && s === 0) {
    // briefcase in the right hand
    const c = tag(col('#5b3a1a'), 'leather');
    ellipsoid(md, 0.045, 0.15, 0.2, c, Hd, { m4: xform(wx + 0.01, wy - 0.3, 0.0), sx, pw: 6, pwy: 6, n: 16, m: 8 });
    pipe(md, [[wx + 0.01, wy - 0.14, -0.05], [wx + 0.01, wy - 0.115, -0.03], [wx + 0.01, wy - 0.115, 0.03], [wx + 0.01, wy - 0.14, 0.05]], 0.008, tag(col('#2b1c0e'), 'leather'), Hd, { sx, n: 6 });
    ellipsoid(md, 0.047, 0.012, 0.012, col('#c9a253'), Hd, { m4: xform(wx + 0.01, wy - 0.17, 0.0), sx, n: 6, m: 4, g: 1 });
  }
  void a;
}

function buildShoe(md, s, a) {
  const Ft = FOOT[s], sx = SX[s];
  const up = tag(col(a.shoes), lum(a.shoes) < 0.12 || a.shoes === '#5c4033' || a.shoes === '#8d5524' ? 'leather' : 'twill');
  const sole = tag(col(lum(a.shoes) < 0.25 ? '#262626' : '#f2f1ec'), 'rubber');
  const y0 = 0, ax = P.hipX;
  // sections along the foot, heel to toe: z, half width, bottom, top
  const S = [
    [-0.072, 0, 0, 0],
    [-0.066, 0.03, 0.004, 0.075],
    [-0.05, 0.04, 0.0, 0.098],
    [-0.015, 0.044, 0.0, 0.11],
    [0.03, 0.046, 0.0, 0.088],
    [0.08, 0.048, 0.0, 0.06],
    [0.13, 0.047, 0.0, 0.048],
    [0.168, 0.04, 0.0, 0.04],
    [0.19, 0.026, 0.002, 0.032],
    [0.199, 0, 0, 0],
  ];
  // the tube helper builds horizontal rings, so build the shoe standing up (z -> y) and turn it over
  const m4 = new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(ax, y0, 0));
  const rings = S.map(([z, hw, b, t]) => {
    const mid = (b + t) / 2, hh = (t - b) / 2;
    // rotation X by +90deg maps local (x, y, z) to (x, -z, y): ring y -> foot z, ring z -> -height
    return { y: z, rx: hw, zf: hh, zb: hh, cz: -mid, w: Ft, c: (th, yy) => (yy < 0.016 ? sole : up) };
  });
  tube(md, rings, { n: 16, pw: 2.8, m4, sx, ref: new THREE.Vector3(ax, 0.04, 0.06) });
}

// ---------------------------------------------------------------------------------------------- face, hair, hats
function buildFace(md, a, kind) {
  md.k = CLOTH.skin;
  const skin = skinTone(a.skin);
  const brow = tag(col(a.hairColor).multiplyScalar(0.7), 'hair');
  const lips = mix(skin, col('#9a3b3b'), 0.3).multiplyScalar(0.84);
  // the head itself
  tube(md, HEADR.map(([y, rx, zf, zb, cz]) => ({ y, rx, zf, zb, cz, w: HEAD, c: skin })), { n: 28, pw: 2.15, ref: new THREE.Vector3(0, 1.67, 0) });
  // ears
  for (const sx of [-1, 1]) ellipsoid(md, 0.011, 0.026, 0.017, skin.clone().multiplyScalar(0.95), HEAD, { m4: xform(0.087, 1.665, -0.004, 0, 0, -0.12), sx, n: 10, m: 6 });
  // nose: bridge and tip
  ellipsoid(md, 0.012, 0.026, 0.015, skin.clone().multiplyScalar(0.97), HEAD, { m4: xform(0, 1.652, 0.094, -0.35, 0, 0), n: 10, m: 6 });
  ellipsoid(md, 0.0115, 0.01, 0.011, skin.clone().multiplyScalar(0.96), HEAD, { m4: xform(0, 1.635, 0.104), n: 10, m: 6 });
  // eyes: white, iris; the eyes bone shuts them to blink
  const iris = tag(col(kind === 'police' ? '#2d2a26' : ['#3b2a1e', '#2a3f5a', '#33452a', '#1d1a17'][Math.abs(hashOf(a.skin + a.hairColor)) % 4]), 'eye');
  for (const sx of [-1, 1]) {
    if (md.lod < 0.5) { // far away an eye is a dark dot
      ellipsoid(md, 0.011, 0.008, 0.006, iris.clone().multiplyScalar(0.6), EYES, { m4: xform(0.034, 1.677, 0.088), sx, n: 6, m: 3 });
      continue;
    }
    ellipsoid(md, 0.0135, 0.0095, 0.008, tag(col('#f2efea'), 'eye'), EYES, { m4: xform(0.034, 1.677, 0.086), sx, n: 10, m: 6 });
    ellipsoid(md, 0.0068, 0.0068, 0.003, iris, EYES, { m4: xform(0.034, 1.677, 0.0925), sx, n: 8, m: 5 });
    ellipsoid(md, 0.0032, 0.0032, 0.0016, tag(col('#0b0b0b'), 'eye'), EYES, { m4: xform(0.034, 1.677, 0.0953), sx, n: 6, m: 4 });
    // brows
    ellipsoid(md, 0.017, 0.0035, 0.005, brow, HEAD, { m4: xform(0.036, 1.6985, 0.093, 0, 0, -0.1), sx, n: 8, m: 4 });
  }
  // mouth
  ellipsoid(md, 0.019, 0.0032, 0.004, lips, HEAD, { m4: xform(0, 1.611, 0.0935), n: 10, m: 4 });
}

const hashOf = (s) => { let h = 3; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return h; };

/** Where the hair starts, all the way round: high on the forehead, above the ears, low at the nape. */
const hairline = (th) => 1.676 + 0.135 * Math.sin(0.0075 + 0.475 * Math.cos(th) - 0.0825 * Math.cos(2 * th));

function buildHair(md, a, covered) {
  const style = a.hair;
  if (style === 'none') return;
  const c = tag(col(a.hairColor), style === 'afro' || style === 'curly' ? 'curly' : 'hair');
  const dark = c.clone().multiplyScalar(0.82);
  md.k = c.k;
  const capC = (t) => mix(dark, c, Math.min(1, t * 1.6));
  const cap = (inf0, inf1, line = hairline) => headShell(md, { bottom: line, inflate: (t) => inf0 + (inf1 - inf0) * t, c: capC });
  if (covered) {
    // under a hat only what shows below it
    if (style === 'long') buildLongHair(md, c, dark);
    else if (style === 'afro') buildAfro(md, c, dark, HAT_BOTTOM[covered] || HAT_BOTTOM.cap);
    else if (style !== 'mohawk') headShell(md, { bottom: hairline, top: () => 1.712, inflate: () => 0.007, c: dark, rows: 3 });
    return;
  }
  if (style === 'short') cap(0.006, 0.016);
  if (style === 'spiky') {
    cap(0.006, 0.012);
    const spikes = [[0, 0.95, 0.36], [0.7, 0.85, 0.36], [-0.7, 0.85, 0.36], [1.6, 0.7, 0.32], [-1.6, 0.7, 0.32], [2.5, 0.6, 0.3], [-2.5, 0.6, 0.3], [3.14, 0.55, 0.28], [0, 0.55, 0.2]];
    for (const [th, el, len] of spikes) {
      const r = 0.1, cx = Math.sin(th) * Math.cos(el) * r * 0.9, cy = 1.7 + Math.sin(el) * r, cz = Math.cos(th) * Math.cos(el) * r - 0.01;
      const m4 = new THREE.Matrix4().lookAt(new THREE.Vector3(0, 0, 0), new THREE.Vector3(cx, cy - 1.67, cz), new THREE.Vector3(0, 1, 0));
      m4.multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
      m4.setPosition(cx, cy, cz);
      tube(md, [{ y: -0.01, rx: 0, zf: 0, zb: 0, w: HEAD, c }, { y: 0, rx: 0.026, zf: 0.026, zb: 0.026, w: HEAD, c }, { y: len * 0.18, rx: 0, zf: 0, zb: 0, w: HEAD, c }], { n: 8, m4 });
    }
  }
  if (style === 'long') { cap(0.008, 0.018, (th) => hairline(th) - 0.012 * Math.cos(th) - 0.02); buildLongHair(md, c, dark); }
  if (style === 'bun') {
    cap(0.006, 0.012);
    ellipsoid(md, 0.042, 0.04, 0.042, c, HEAD, { m4: xform(0, 1.785, -0.1), n: 12, m: 8 });
  }
  if (style === 'curly') {
    cap(0.012, 0.024);
    const r = new Rng(hashOf(a.hairColor + a.skin));
    for (let i = 0; i < 26; i++) {
      const th = r.float(-Math.PI, Math.PI), el = r.float(0.15, 1.35);
      if (Math.cos(th) > 0.55 && el < 0.55) continue; // keep the forehead clear
      const x = Math.sin(th) * Math.cos(el) * 0.105, y = 1.69 + Math.sin(el) * 0.125, z = Math.cos(th) * Math.cos(el) * 0.118 - 0.01;
      ellipsoid(md, 0.028, 0.026, 0.028, i % 3 ? c : dark, HEAD, { m4: xform(x, y, z), n: 8, m: 5 });
    }
  }
  if (style === 'afro') buildAfro(md, c, dark);
  if (style === 'mohawk') {
    headShell(md, { bottom: hairline, inflate: () => 0.0025, c: tag(mix(skinTone(a.skin), dark, 0.45), 'hair'), rows: 6 }); // shaved sides
    for (let i = 0; i < 7; i++) {
      const el = lerp(0.45, -0.5, i / 6) + Math.PI / 2; // front to back over the top
      const y = 1.676 + Math.sin(el) * 0.135, z = Math.cos(el) * 0.118 - 0.01;
      ellipsoid(md, 0.014, 0.05, 0.03, c, HEAD, { m4: xform(0, y + 0.012, z, el - Math.PI / 2, 0, 0), n: 8, m: 6 });
    }
  }
}

/** Where each hat's crown meets the head (what a big hairdo puffs out from underneath). */
const HAT_BOTTOM = {
  cap: (th) => 1.707 + 0.012 * Math.cos(th),
  police: (th) => 1.707 + 0.012 * Math.cos(th),
  beanie: (th) => 1.668 + 0.022 * Math.cos(th),
  cowboy: () => 1.716,
  tophat: () => 1.716,
  chef: () => 1.7,
};

/** Smooth bumps for tight curls: a few waves round the head and up it, the same for the same seed. */
function curlField(seed) {
  const r = new Rng(seed);
  const waves = [];
  for (let i = 0; i < 6; i++) waves.push([r.int(5, 12), r.float(3, 7), r.float(0, 6.283), r.float(0, 6.283), r.float(0.5, 1)]);
  const tot = waves.reduce((a, w) => a + w[4], 0);
  return (th, t) => {
    let v = 0;
    for (const [a, b, p, q, wt] of waves) v += wt * Math.sin(a * th + p + Math.sin(b * t + q) * 1.3) * Math.cos(b * t * 3.1 + q + th * 2);
    return v / tot; // about -1..1
  };
}

/**
 * Afro: one full, round mass of tight curls. It grows out of the hairline all the way round and closes back onto
 * the scalp underneath, so it has volume from every side. Under a hat (hatBottom given) it is the part that puffs
 * out below the hat.
 */
function buildAfro(md, c, dark, hatBottom = null) {
  const n = md.seg(46, 12), rows = md.seg(hatBottom ? 9 : 16, 5);
  const curl = curlField(hashOf('afro' + c.getHexString()));
  const bumpK = 0.011 * Math.min(1, md.lod * 1.4);
  const deep = dark.clone().multiplyScalar(0.62), lit = mix(c, col('#ffffff'), 0.06);
  const yTop = HEADR[HEADR.length - 2][0];
  md.begin();
  const grid = [];
  for (let k = 0; k <= rows; k++) {
    const t = k / rows, row = [];
    for (let j = 0; j < n; j++) {
      const th = (j / n) * Math.PI * 2, co = Math.cos(th), si = Math.sin(th);
      const back = (1 - co) / 2;
      const yb = hairline(th) - 0.012 * back;
      let ye = hatBottom ? hatBottom(th) : yTop;
      // under a hat: no hair where the hat already comes down past the hairline (the forehead)
      const room = hatBottom ? Math.min(1, Math.max(0, (ye - yb) / 0.035)) : 1;
      if (ye < yb) ye = yb;
      const A = (hatBottom ? 0.062 + 0.014 * back : 0.074 + 0.016 * back) * room;
      let puff, lift = 0;
      if (hatBottom) puff = 0.8 * Math.pow(Math.sin(Math.PI * t), 0.7) * A + 0.016 * t * room;
      else { puff = A * Math.sin(Math.min(1, t / 0.28) * Math.PI / 2); lift = puff * t * t * 1.05; }
      const b = curl(th, t);
      const edge = Math.min(1, t / 0.12);
      puff += bumpK * b * edge * room;
      const y0 = lerp(yb, ye, t);
      const [, rx, zf, zb, cz] = headRing(y0);
      // the mass hangs a little below the hairline at the sides and back, framing the face
      const droop = A * Math.pow(1 - t, 3) * Math.sin(Math.min(1, t / 0.3) * Math.PI / 2) * 0.55 * (0.35 + 0.65 * back);
      const x = (rx + puff) * si, z = cz + (co >= 0 ? zf + puff : zb + puff) * co;
      const shade = Math.min(1, Math.max(0, 0.62 + 0.38 * b));
      const cc = t < 0.08 && !hatBottom ? deep : mix(mix(deep, c, shade), lit, Math.max(0, b) * 0.35 * t);
      row.push(md.vert(x, y0 + lift - droop, z, cc, HEAD));
    }
    grid.push(row);
  }
  const I = md.idx[0];
  for (let k = 0; k < rows; k++) {
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n, A = grid[k], B = grid[k + 1];
      I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]);
    }
  }
  if (!hatBottom) {
    const top = grid[rows];
    let px = 0, py = 0, pz = 0;
    for (const v of top) { px += md.pos[v * 3]; py += md.pos[v * 3 + 1]; pz += md.pos[v * 3 + 2]; }
    const pole = md.vert(px / n, py / n + 0.012, pz / n, c, HEAD);
    for (let j = 0; j < n; j++) I.push(top[j], top[(j + 1) % n], pole);
  }
  md.end(new THREE.Vector3(0, 1.7, -0.01));
}

function buildLongHair(md, c, dark) {
  // a curtain down the back to the shoulders and two locks in front of the ears
  const w = (k) => [[HEAD, 1 - k * 0.7], [CHEST, k * 0.7]];
  tube(md, [
    { y: 1.34, rx: 0, zf: 0, zb: 0, cz: -0.085, w: w(1), c: dark },
    { y: 1.35, rx: 0.1, zf: 0.018, zb: 0.03, cz: -0.088, w: w(1), c: dark },
    { y: 1.42, rx: 0.118, zf: 0.024, zb: 0.034, cz: -0.095, w: w(0.85), c },
    { y: 1.52, rx: 0.11, zf: 0.03, zb: 0.036, cz: -0.1, w: w(0.4), c },
    { y: 1.6, rx: 0.1, zf: 0.035, zb: 0.04, cz: -0.1, w: w(0.1), c },
    { y: 1.66, rx: 0.095, zf: 0.035, zb: 0.04, cz: -0.095, w: HEAD, c },
    { y: 1.67, rx: 0, zf: 0, zb: 0, cz: -0.095, w: HEAD, c },
  ], { n: 18, pw: 2.4 });
  for (const sx of [-1, 1]) {
    tube(md, [
      { y: 1.5, rx: 0, zf: 0, zb: 0, cx: 0.082, cz: 0.0, w: HEAD, c: dark },
      { y: 1.51, rx: 0.016, zf: 0.024, zb: 0.024, cx: 0.082, cz: 0.0, w: HEAD, c },
      { y: 1.6, rx: 0.018, zf: 0.03, zb: 0.03, cx: 0.09, cz: 0.0, w: HEAD, c },
      { y: 1.69, rx: 0.016, zf: 0.035, zb: 0.035, cx: 0.092, cz: -0.005, w: HEAD, c },
      { y: 1.7, rx: 0, zf: 0, zb: 0, cx: 0.09, cz: -0.005, w: HEAD, c },
    ], { n: 10, sx });
  }
}

function buildHat(md, style, a, kind) {
  if (!style || style === 'none') return;
  const c = tag(col(a.topColor), style === 'beanie' ? 'knit' : 'twill');
  md.k = CLOTH.twill;
  if (style === 'cap' || style === 'police') {
    const crown = style === 'police' ? tag(col('#1b2f4f'), 'twill') : c;
    const brim = style === 'police' ? tag(col('#111111'), 'leather') : c.clone().multiplyScalar(0.78);
    headShell(md, { bottom: (th) => 1.707 + 0.012 * Math.cos(th), inflate: (t) => 0.013 + t * 0.004, c: crown, rows: 7 });
    // the peak: a flat, slightly curved plate out front
    ellipsoid(md, 0.075, 0.0055, 0.06, brim, HEAD, { m4: xform(0, 1.714, 0.118, 0.22, 0, 0), n: 18, m: 4, pw: 2.2 });
    ellipsoid(md, 0.008, 0.005, 0.008, crown.clone().multiplyScalar(0.8), HEAD, { m4: xform(0, 1.828, -0.012), n: 6, m: 4 });
    if (style === 'police') ellipsoid(md, 0.014, 0.017, 0.004, col('#e8c25a'), HEAD, { m4: xform(0, 1.758, 0.104, -0.2, 0, 0), n: 8, m: 5, g: 1 });
  }
  if (style === 'beanie') {
    headShell(md, { bottom: (th) => 1.672 + 0.022 * Math.cos(th), inflate: (t) => 0.016 + t * 0.012, c, rows: 8 });
    headShell(md, { bottom: (th) => 1.668 + 0.022 * Math.cos(th), top: (th) => 1.705 + 0.022 * Math.cos(th), inflate: () => 0.023, c: c.clone().multiplyScalar(0.85), rows: 2 });
    ellipsoid(md, 0.028, 0.026, 0.028, tag(col('#f2f2ee'), 'fleece'), HEAD, { m4: xform(0, 1.843, -0.012), n: 10, m: 6 });
  }
  if (style === 'cowboy') {
    const b = tag(col('#8a5a2b'), 'wool'); // felt
    tube(md, [
      { y: 1.715, rx: 0, zf: 0, zb: 0, w: HEAD, c: b },
      { y: 1.716, rx: 0.098, zf: 0.112, zb: 0.112, w: HEAD, c: b },
      { y: 1.735, rx: 0.098, zf: 0.112, zb: 0.112, w: HEAD, c: tag(col('#4a2f17'), 'leather') },
      { y: 1.745, rx: 0.097, zf: 0.11, zb: 0.11, w: HEAD, c: b },
      { y: 1.83, rx: 0.088, zf: 0.1, zb: 0.1, w: HEAD, c: b },
      { y: 1.855, rx: 0.06, zf: 0.07, zb: 0.07, w: HEAD, c: b },
      { y: 1.85, rx: 0, zf: 0, zb: 0, w: HEAD, c: b },
    ], { n: 20, ref: new THREE.Vector3(0, 1.78, 0) });
    brimRing(md, 0.1, 0.19, 1.718, b, (th) => 0.06 * Math.sin(th) ** 2);
  }
  if (style === 'headphones') {
    const band = tag(col('#202022'), 'leather'), cup = tag(col('#d8343f'), 'gloss');
    const pts = [];
    for (let i = 0; i <= 14; i++) { const ang = Math.PI * (i / 14); pts.push([Math.cos(ang) * 0.103, 1.676 + Math.sin(ang) * 0.143, -0.008]); }
    pipe(md, pts, 0.008, band, HEAD, { n: 8 });
    for (const sx of [-1, 1]) {
      const m4 = new THREE.Matrix4().makeRotationZ(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0.1, 1.668, -0.004));
      tube(md, [
        { y: -0.02, rx: 0, zf: 0, zb: 0, w: HEAD, c: band },
        { y: -0.02, rx: 0.036, zf: 0.036, zb: 0.036, w: HEAD, c: band },
        { y: 0.0, rx: 0.04, zf: 0.04, zb: 0.04, w: HEAD, c: cup },
        { y: 0.018, rx: 0.036, zf: 0.036, zb: 0.036, w: HEAD, c: cup },
        { y: 0.022, rx: 0, zf: 0, zb: 0, w: HEAD, c: cup },
      ], { n: 14, m4, sx, ref: new THREE.Vector3(0.1, 1.668, -0.004) });
    }
  }
  if (style === 'chef') {
    const w = col('#f7f7f4');
    tube(md, [
      { y: 1.7, rx: 0, zf: 0, zb: 0, w: HEAD, c: w },
      { y: 1.701, rx: 0.1, zf: 0.112, zb: 0.116, cz: -0.006, w: HEAD, c: w },
      { y: 1.78, rx: 0.103, zf: 0.114, zb: 0.118, cz: -0.006, w: HEAD, c: w },
      { y: 1.8, rx: 0, zf: 0, zb: 0, w: HEAD, c: w },
    ], { n: 22, ref: new THREE.Vector3(0, 1.75, 0) });
    ellipsoid(md, 0.135, 0.075, 0.14, w, HEAD, { m4: xform(0, 1.845, -0.008), n: 22, m: 8 });
  }
  if (style === 'tophat') {
    const k = tag(col('#151518'), 'wool');
    tube(md, [
      { y: 1.716, rx: 0, zf: 0, zb: 0, w: HEAD, c: k },
      { y: 1.717, rx: 0.09, zf: 0.1, zb: 0.1, w: HEAD, c: k },
      { y: 1.75, rx: 0.091, zf: 0.101, zb: 0.101, w: HEAD, c: tag(col('#a31621'), 'nylon') },
      { y: 1.755, rx: 0.091, zf: 0.101, zb: 0.101, w: HEAD, c: k },
      { y: 1.92, rx: 0.095, zf: 0.105, zb: 0.105, w: HEAD, c: k },
      { y: 1.921, rx: 0, zf: 0, zb: 0, w: HEAD, c: k },
    ], { n: 22, ref: new THREE.Vector3(0, 1.8, 0) });
    brimRing(md, 0.095, 0.15, 1.718, k, (th) => 0.012 * Math.sin(th) ** 2);
  }
  if (style === 'crown') {
    const gold = col('#e3b23c');
    tube(md, [
      { y: 1.735, rx: 0.098, zf: 0.108, zb: 0.112, w: HEAD, c: gold },
      { y: 1.775, rx: 0.102, zf: 0.112, zb: 0.116, w: HEAD, c: gold },
      { y: 1.775, rx: 0.094, zf: 0.104, zb: 0.108, w: HEAD, c: gold },
      { y: 1.735, rx: 0.09, zf: 0.1, zb: 0.104, w: HEAD, c: gold },
    ], { n: 24, g: 1, closeRows: true, ref: new THREE.Vector3(0, 1.755, 0) });
    for (let i = 0; i < 7; i++) {
      const th = (i / 7) * Math.PI * 2;
      const m4 = xform(Math.sin(th) * 0.1, 1.775, Math.cos(th) * 0.11 - 0.002);
      tube(md, [{ y: 0, rx: 0.018, zf: 0.01, zb: 0.01, w: HEAD, c: gold }, { y: 0.045, rx: 0, zf: 0, zb: 0, w: HEAD, c: gold }], { n: 6, m4, g: 1, ref: new THREE.Vector3(Math.sin(th) * 0.1, 1.785, Math.cos(th) * 0.11) });
      ellipsoid(md, 0.008, 0.008, 0.008, gold, HEAD, { m4: xform(Math.sin(th) * 0.1, 1.823, Math.cos(th) * 0.11), n: 6, m: 4, g: 1 });
    }
    ellipsoid(md, 0.011, 0.014, 0.006, col('#c1121f'), HEAD, { m4: xform(0, 1.755, 0.116), n: 8, m: 5, g: 1 });
  }
  void kind;
}

/** A flat hat brim (a thin ring) with the sides curled up by lift(theta). */
function brimRing(md, r0, r1, y, c, lift) {
  const rows = [];
  const steps = [[r0, 0], [r0 + (r1 - r0) * 0.5, 0], [r1, 0], [r1, -0.008], [r0 + (r1 - r0) * 0.5, -0.008], [r0, -0.008]];
  for (const [r, dy] of steps) {
    const k = (r - r0) / (r1 - r0);
    rows.push({ r, dy, k });
  }
  md.begin();
  const n = 28, grid = [];
  for (const { r, dy, k } of rows) {
    const row = [];
    for (let j = 0; j < n; j++) {
      const th = (j / n) * Math.PI * 2;
      row.push(md.vert(Math.sin(th) * r, y + dy + lift(th) * k * k, Math.cos(th) * r * 1.08 - 0.006, c, HEAD));
    }
    grid.push(row);
  }
  const I = md.idx[0];
  for (let k = 0; k < grid.length; k++) {
    const A = grid[k], B = grid[(k + 1) % grid.length];
    for (let j = 0; j < n; j++) { const j1 = (j + 1) % n; I.push(A[j], A[j1], B[j1], A[j], B[j1], B[j]); }
  }
  // a ring: check against the middle of its own section
  orientRing(md, grid, n, y - 0.004, (r0 + r1) / 2);
}

function orientRing(md, grid, n, y, rm) {
  const p = md.pos, I = md.idx[0];
  const a = grid[0][0] * 3, b = grid[0][1] * 3, c = grid[1][1] * 3;
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
  const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  // the point in the middle of the brim's section at theta = 0 is (0, y, rm)
  const s = nx * (p[a] - 0) + ny * (p[a + 1] - y) + nz * (p[a + 2] - rm);
  if (s >= 0) return;
  for (let i = md.mark[0]; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; }
  void n;
}

function buildGlasses(md, style) {
  if (!style || style === 'none') return;
  const frame = tag(col(style === 'star' ? '#ff4fa3' : style === 'monocle' ? '#d9a93a' : '#1b1b20'), 'gloss');
  md.k = CLOTH.gloss;
  const y = 1.677, z = 0.101;
  const loop = (cx, rx, ry, t, pw = 2, g = 0) => {
    const pts = [];
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      pts.push([cx + rx * spow(Math.cos(a), 2 / pw), y + ry * spow(Math.sin(a), 2 / pw), z]);
    }
    pipe(md, pts, t, frame, EYES === 0 ? HEAD : HEAD, { n: 6, g });
  };
  const temples = (t) => {
    for (const sx of [-1, 1]) pipe(md, [[0.058, y + 0.006, z - 0.006], [0.084, y + 0.008, 0.06], [0.092, y + 0.004, -0.005], [0.09, y - 0.012, -0.03]], t, frame, HEAD, { n: 5, sx });
  };
  if (style === 'round' || style === 'nerd') {
    const t = style === 'nerd' ? 0.0042 : 0.0024, pw = style === 'nerd' ? 3.4 : 2;
    for (const sx of [-1, 1]) loop(0.035 * sx, 0.022, style === 'nerd' ? 0.017 : 0.02, t, pw);
    pipe(md, [[-0.014, y + 0.005, z + 0.004], [0, y + 0.008, z + 0.006], [0.014, y + 0.005, z + 0.004]], t, frame, HEAD, { n: 5 });
    temples(t);
  }
  if (style === 'sun') {
    for (const sx of [-1, 1]) ellipsoid(md, 0.025, 0.017, 0.004, col('#121214'), HEAD, { m4: xform(0.035 * sx, y, z + 0.002), n: 14, m: 5, pw: 2.6, g: 1 });
    pipe(md, [[-0.012, y + 0.008, z + 0.004], [0, y + 0.01, z + 0.006], [0.012, y + 0.008, z + 0.004]], 0.0028, frame, HEAD, { n: 5 });
    temples(0.0028);
  }
  if (style === 'star') {
    for (const sx of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= 10; i++) { const r = i % 2 ? 0.012 : 0.028, ang = (i / 10) * Math.PI * 2 + Math.PI / 2; pts.push([0.036 * sx + Math.cos(ang) * r, y + Math.sin(ang) * r, z + 0.002]); }
      pipe(md, pts, 0.004, frame, HEAD, { n: 5 });
      ellipsoid(md, 0.016, 0.016, 0.002, tag(col('#ffb8dc'), 'eye'), HEAD, { m4: xform(0.036 * sx, y, z), n: 10, m: 4 });
    }
    temples(0.003);
  }
  if (style === 'monocle') {
    loop(-0.035, 0.022, 0.022, 0.0026, 2, 1);
    const pts = [];
    for (let i = 0; i <= 8; i++) { const k = i / 8; pts.push([-0.057 - k * 0.03, y - 0.01 - k * 0.11, z - 0.02 - k * 0.07 + Math.sin(k * Math.PI) * 0.01]); }
    pipe(md, pts, 0.0012, frame, HEAD, { n: 4, g: 1 });
  }
}

function buildAccessory(md, a, kind, B, rows) {
  const acc = a.acc;
  const g = B.g;
  md.k = CLOTH.jersey;
  if (acc === 'tie' && a.top !== 'suit' && a.top !== 'tux') {
    const c = tag(col('#8e1b25'), 'nylon');
    // follows the chest down, just off the shirt
    const tw = (y) => (y > 1.44 ? 0.012 : y > 1.19 ? lerp(0.018, 0.0085, (y - 1.19) / 0.25) : 0.018 * clamp((y - 1.155) / 0.035, 0, 1));
    panel(md, rows, { y0: 1.155, y1: 1.465, x0: (y) => -tw(y), x1: tw, off: 0.004, c, n: 2, m: 10 });
    ellipsoid(md, 0.013, 0.011, 0.007, c, CHEST, { m4: xform(0, 1.468, frontZ(rows, 0, 1.468) + 0.006), n: 8, m: 5 });
  }
  if (acc === 'scarf') {
    const c = tag(col('#c42b2b'), 'knit');
    const pts = [];
    for (let i = 0; i <= 16; i++) { const ang = (i / 16) * Math.PI * 2; pts.push([Math.sin(ang) * 0.075, 1.49 + Math.cos(ang) * 0.008, Math.cos(ang) * 0.075]); }
    pipe(md, pts, 0.024, c, [[NECK, 0.5], [CHEST, 0.5]], { n: 8 });
    pipe(md, [[0.035, 1.47, 0.085], [0.04, 1.4, 0.115], [0.045, 1.32, 0.122]], 0.016, c, CHEST, { n: 6 });
  }
  if (acc === 'backpack') {
    const c = tag(col('#3b5b44'), 'nylon'), d = c.clone().multiplyScalar(0.7);
    ellipsoid(md, 0.13 * g, 0.17, 0.065, c, CHEST, { m4: xform(0, 1.24, -0.105 * g - 0.07), n: 16, m: 8, pw: 4, pwy: 4 });
    ellipsoid(md, 0.09 * g, 0.07, 0.03, d, CHEST, { m4: xform(0, 1.17, -0.105 * g - 0.135), n: 12, m: 6, pw: 4, pwy: 4 });
    for (const sx of [-1, 1]) {
      pipe(md, [[0.085, 1.36, -0.13 * g], [0.1, 1.46, -0.07], [0.105, 1.475, 0.0], [0.11, 1.43, 0.09 * g], [0.12, 1.3, 0.125 * g], [0.13, 1.17, 0.115 * g], [0.12, 1.1, -0.09 * g]], 0.011, d, (k) => (k < 0.8 ? CHEST : [[CHEST, 0.6], [SPINE, 0.4]]), { n: 6, sx });
    }
  }
  if (acc === 'mustache' || acc === 'beard') {
    const c = tag(col(a.hairColor), 'hair');
    for (const sx of [-1, 1]) ellipsoid(md, 0.017, 0.006, 0.006, c, HEAD, { m4: xform(0.013, 1.624, 0.102, 0, 0, -0.22), sx, n: 8, m: 5 });
  }
  if (acc === 'beard') {
    const c = tag(col(a.hairColor), 'hair');
    headShell(md, {
      bottom: () => 1.547, top: (th) => 1.604 + 0.055 * Math.min(1, Math.abs(th) / 1.3), inflate: (t) => 0.006 + 0.006 * (1 - t),
      th0: -1.75, th1: 1.75, n: 20, rows: 5, c,
    });
  }
  if (acc === 'chain') {
    const gold = col('#e3b23c');
    const pts = [];
    for (let i = 0; i <= 20; i++) { const ang = (i / 20) * Math.PI * 2; pts.push([Math.sin(ang) * 0.095 * g, 1.43 + Math.cos(ang) * 0.06 - 0.02 * Math.cos(ang) ** 2, Math.cos(ang) * 0.105 * g + 0.012]); }
    pipe(md, pts, 0.005, gold, CHEST, { n: 6, g: 1 });
  }
  if (acc === 'cape') {
    const c = tag(col('#a3161f'), 'nylon');
    md.begin();
    const grid = [];
    const rows = 9, n = 12;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows, y = lerp(1.47, 0.56, t), hw = lerp(0.16, 0.27, t) * g;
      const w = t < 0.12 ? CHEST : [[CHEST, Math.max(0, 0.6 - t)], [CAPE, Math.min(1, 0.4 + t)]];
      const row = [];
      // a closed flat section: across the back and back again, 8 mm thick
      for (let j = 0; j < n * 2; j++) {
        const u = j < n ? j / (n - 1) : 1 - (j - n) / (n - 1);
        const x = lerp(-hw, hw, u);
        const z = -0.11 * g - 0.03 - 0.045 * (1 - (2 * u - 1) ** 2) - t * 0.03 - (j < n ? 0 : 0.008);
        row.push(md.vert(x, y, z, k > rows - 1 ? c.clone().multiplyScalar(0.8) : c, w));
      }
      grid.push(row);
    }
    const I = md.idx[0], N = n * 2;
    for (let k = 0; k < rows; k++) for (let j = 0; j < N; j++) { const j1 = (j + 1) % N; I.push(grid[k][j], grid[k][j1], grid[k + 1][j1], grid[k][j], grid[k + 1][j1], grid[k + 1][j]); }
    // close top and bottom with fans
    for (const k of [0, rows]) {
      const cy = grid[k].reduce((s, i) => s + md.pos[i * 3 + 1], 0) / N;
      const cz = grid[k].reduce((s, i) => s + md.pos[i * 3 + 2], 0) / N;
      const ci = md.vert(0, cy, cz, c, k === 0 ? CHEST : CAPE);
      for (let j = 0; j < N; j++) I.push(grid[k][j], grid[k][(j + 1) % N], ci);
    }
    md.end(new THREE.Vector3(0, 1.0, -0.12 * g - 0.065));
  }
  if (a.top === 'hoodie') {
    // the hood bunched up at the back of the neck
    const c = tag(col(a.topColor).multiplyScalar(0.86), 'fleece');
    const half = [[0.018, 1.425], [0.05, 1.462], [0.08, 1.5, 0.018], [0.078, 1.512, -0.05], [0.04, 1.52, -0.085]];
    const ctl = [];
    for (const [x, y, z] of half) ctl.push(new THREE.Vector3(x * g, y, z ?? frontZ(rows, x * g, y) + 0.008));
    const path = [...ctl.map((v) => v.clone().setX(-v.x)), new THREE.Vector3(0, 1.522, -0.094), ...ctl.slice().reverse()];
    const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
    const pts = curve.getPoints(28).map((v) => [v.x, v.y, v.z]);
    pipe(md, pts, (k) => 0.009 + 0.037 * Math.sin(k * Math.PI) ** 1.3, c, (k) => (Math.abs(k - 0.5) < 0.3 ? [[CHEST, 0.75], [NECK, 0.25]] : CHEST), { n: 10 });
  }
  if (a.top === 'jacket' || kind === 'police') {
    // a stand-up collar
    const c = tag(col(a.top === 'tux' ? '#1d1d24' : a.topColor).multiplyScalar(0.9), topKind(a, kind));
    tube(md, [
      { y: 1.475, rx: 0.068, zf: 0.066, zb: 0.07, cz: -0.004, w: [[CHEST, 0.6], [NECK, 0.4]], c },
      { y: 1.53, rx: 0.062, zf: 0.06, zb: 0.064, cz: -0.004, w: [[CHEST, 0.3], [NECK, 0.7]], c },
      { y: 1.53, rx: 0.056, zf: 0.054, zb: 0.058, cz: -0.004, w: [[CHEST, 0.3], [NECK, 0.7]], c },
      { y: 1.475, rx: 0.06, zf: 0.058, zb: 0.062, cz: -0.004, w: [[CHEST, 0.6], [NECK, 0.4]], c },
    ], { n: 18, closeRows: true, ref: new THREE.Vector3(0, 1.5, 0) });
  }
}

// ---------------------------------------------------------------------------------------------- materials
let MATS = null;
function charMaterials() {
  if (!MATS) {
    MATS = [
      patchCloth(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 })),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.85 }),
    ];
  }
  return MATS;
}

const G = {};
const geo = (k, make) => G[k] || (G[k] = make());
const heldMat = (c, extra = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...extra });
const HELD = {};
const heldMats = () => HELD.m || (HELD.m = {
  wood: heldMat('#b9874f', { roughness: 0.55 }), grip: heldMat('#1c1c20'), box: heldMat('#c39058', { roughness: 0.85 }),
  tape: heldMat('#e6d29e', { roughness: 0.5 }), star: new THREE.MeshBasicMaterial({ color: '#ffd23f' }),
});

function starShape(r1 = 0.1, r2 = 0.045) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}

// ---------------------------------------------------------------------------------------------- pose channels
// hips position and rotation, spine, chest, neck, head, cape; then per side: arm (6) and leg (6)
const HX = 0, HY = 1, HZ = 2, HRX = 3, HRY = 4, HRZ = 5, SRX = 6, SRY = 7, SRZ = 8, CRX = 9, CRY = 10, CRZ = 11;
const NRX = 12, NRY = 13, DRX = 14, DRY = 15, DRZ = 16, CAPEX = 17;
const ARM = [18, 24], LEG = [30, 36]; // arm: uarm x y z, farm x, hand x z;  leg: thigh x y z, shin x, foot x z
const NCH = 42;
const UPPER_FROM = SRX, UPPER_TO = 30; // spine .. arms: what an upper-body pose replaces

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
const _hip = new THREE.Vector3(), _he = new THREE.Euler(0, 0, 0, 'YXZ');

export class Character {
  /**
   * @param {object} app appearance
   * @param {object} opts { kind: 'player'|'npc'|'police'|'driver'|'boss', scale }
   */
  constructor(app = DEFAULT_APPEARANCE, opts = {}) {
    this.opts = { kind: 'player', scale: 1, ...opts };
    this.root = new THREE.Group();
    this.root.name = 'character';
    this.t = Math.random() * 10;
    this.seed = Math.random() * 100;
    this.phase = Math.random() * Math.PI * 2;
    this.move = 0; this.spd = 0; this.acc = 0; this.vy = 0; this.turn = 0; this.bank = 0;
    this.runW = 0; this.sprW = 0; this.stride = 1.5;
    this.blinkT = 2 + Math.random() * 3;
    this.anim = 0; this.prevAnim = 0;
    this.lookYaw = 0;
    this.landT = 9; this.landK = 0; this.airLead = 0; this.airMove = 0;
    this.w = { sit: 0, air: 0, cheer: 0, stunned: 0, grabbed: 0, interact: 0, escorted: 0, carry: 0, swing: 0 };
    this.L = new Float32Array(NCH); this.R = new Float32Array(NCH); this.T = new Float32Array(NCH);
    this.lastPos = null; this.lastRy = 0;
    this.build(app);
  }

  build(app) {
    const a = { ...DEFAULT_APPEARANCE, ...app };
    this.app = a;
    this.disposeOwn();
    if (this.body) this.root.remove(this.body);
    const kind = this.opts.kind;
    const B = bodyBuild(a, kind);
    this.B = B;
    const covered = ['cap', 'beanie', 'cowboy', 'tophat', 'chef', 'crown'].includes(a.hat) || kind === 'police';
    const make = (lod) => {
      const md = new MeshData(lod);
      const torso = buildBody(md, a, kind, B);
      buildFace(md, a, kind);
      const hat = kind === 'police' ? 'police' : a.hat;
      buildHair(md, a, covered && a.hat !== 'crown' ? hat : null);
      const v0 = md.pos.length;
      buildHat(md, hat, a, kind);
      // a crown sits on top of an afro, not inside it
      if (hat === 'crown' && a.hair === 'afro') for (let i = v0 + 1; i < md.pos.length; i += 3) md.pos[i] += 0.06;
      buildGlasses(md, a.glasses);
      buildAccessory(md, a, kind, B, torso);
      return md;
    };
    const md = make(1), mdFar = make(0.34);

    // skeleton (rest pose matches the mesh)
    const bones = [];
    for (let i = 0; i < NBONES; i++) bones.push(new THREE.Bone());
    const link = (i, parent, x, y, z) => { bones[i].position.set(x, y, z); if (parent >= 0) bones[parent].add(bones[i]); };
    link(ROOT, -1, 0, 0, 0);
    link(HIPS, ROOT, 0, P.hips, 0);
    link(SPINE, HIPS, 0, P.spine - P.hips, 0);
    link(CHEST, SPINE, 0, P.chest - P.spine, 0);
    link(NECK, CHEST, 0, P.neck - P.chest, 0);
    link(HEAD, NECK, 0, P.head - P.neck, 0);
    link(EYES, HEAD, 0, P.eyes - P.head, 0.09);
    link(CAPE, CHEST, 0, 1.47 - P.chest, -0.12);
    const shX = P.shX * (1 - B.fem * 0.05);
    for (let s = 0; s < 2; s++) {
      link(UARM[s], CHEST, SX[s] * shX, P.shY - P.chest, 0);
      link(FARM[s], UARM[s], 0, P.elY - P.shY, 0);
      link(HAND[s], FARM[s], 0, P.wrY - P.elY, 0);
      link(THIGH[s], HIPS, SX[s] * P.hipX, P.hipY - P.hips, 0);
      link(SHIN[s], THIGH[s], 0, P.kneeY - P.hipY, 0);
      link(FOOT[s], SHIN[s], 0, P.ankleY - P.kneeY, 0);
      bones[UARM[s]].rotation.order = 'ZXY';
      bones[THIGH[s]].rotation.order = 'ZXY';
    }
    for (const i of [HIPS, SPINE, CHEST, NECK, HEAD]) bones[i].rotation.order = 'YXZ';
    this.bones = bones;

    // two meshes on one skeleton: the detailed one close up, a lighter one (about a sixth of the triangles) further away
    const mats = charMaterials();
    const skinned = (m) => {
      const mesh = new THREE.SkinnedMesh(m.geometry(), m.idx[1].length ? mats : mats[0]);
      mesh.castShadow = true;
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.25);
      mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-0.9, -0.2, -0.9), new THREE.Vector3(0.9, 2.2, 0.9));
      return mesh;
    };
    const mesh = skinned(md), far = skinned(mdFar);
    mesh.add(bones[ROOT]);
    mesh.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    mesh.bind(skeleton);
    far.bind(skeleton, mesh.bindMatrix);
    const lod = new THREE.LOD();
    lod.addLevel(mesh, 0, 0.08);
    lod.addLevel(far, LOD_FAR, 0.08);
    this.mesh = mesh; this.meshFar = far;
    this.ownGeos = [mesh.geometry, far.geometry];

    const body = new THREE.Group();
    const sc = this.opts.scale * B.h * (kind === 'driver' ? 1.0 : 1);
    body.scale.setScalar(sc);
    const lean = new THREE.Group();
    lean.add(lod);
    body.add(lean);
    this.root.add(body);
    this.body = body; this.leanGroup = lean;
    // handles other code uses
    this.head = bones[HEAD];
    this.handR = bones[HAND[0]];
    this.legs = [bones[THIGH[0]], bones[THIGH[1]]];
    this.stars = null;
    this.update(0, this.anim);
  }

  setOutlineVisible() {}

  disposeOwn() {
    for (const g of this.ownGeos || []) g.dispose();
    this.ownGeos = [];
  }

  setAppearance(app) {
    const held = this.heldKind;
    if (this.held) { this.held.removeFromParent(); this.held = null; }
    this.heldKind = null;
    this.build(app);
    if (held) this.setHeld(held);
  }

  /** Something in the hands: 'bat', 'box' or null. */
  setHeld(kind) {
    if (this.heldKind === kind) return;
    if (this.held) { this.held.removeFromParent(); this.held = null; }
    this.heldKind = kind;
    const M = heldMats();
    if (kind === 'box') {
      // a parcel carried in front of the chest with both hands
      const g = new THREE.Mesh(geo('heldBox', () => new THREE.BoxGeometry(0.42, 0.3, 0.34)), M.box);
      const tape = new THREE.Mesh(geo('heldTape', () => new THREE.BoxGeometry(0.43, 0.012, 0.08)), M.tape);
      tape.position.y = 0.152;
      g.add(tape);
      g.position.set(0, -0.2, 0.3);
      g.castShadow = true;
      this.bones[CHEST].add(g);
      this.held = g;
    } else if (kind === 'bat') {
      const g = new THREE.Group();
      const bat = new THREE.Mesh(geo('batBody', () => {
        const pts = [[0, -0.06], [0.017, -0.06], [0.02, -0.045], [0.014, -0.035], [0.014, 0.2], [0.02, 0.38], [0.032, 0.58], [0.034, 0.74], [0.028, 0.77], [0, 0.775]];
        return new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 14);
      }), M.wood);
      const grip = new THREE.Mesh(geo('batGrip', () => new THREE.CylinderGeometry(0.0165, 0.0165, 0.2, 10).translate(0, 0.07, 0)), M.grip);
      g.add(bat, grip);
      bat.castShadow = true;
      // held in the fist, pointing forward and up
      g.position.set(0, -0.1, 0.012);
      g.rotation.set(Math.PI / 2 + 0.25, 0, 0);
      this.bones[HAND[0]].add(g);
      this.held = g;
    }
  }

  /** Little stars circling the head while stunned. */
  setStunned(v) {
    if (v && !this.stars) {
      const g = new THREE.Group();
      const geoS = geo('stunStar', () => new THREE.ExtrudeGeometry(starShape(0.035, 0.016), { depth: 0.012, bevelEnabled: false }));
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(geoS, heldMats().star);
        const a = (i / 3) * Math.PI * 2;
        m.position.set(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15);
        g.add(m);
      }
      g.position.y = 0.3;
      this.bones[HEAD].add(g);
      this.stars = g;
    }
    if (this.stars) this.stars.visible = !!v;
  }

  /** The seat is this far above the character's origin when it sits (feet on the floor). */
  get sitHip() { return SIT_HIP; }

  // ------------------------------------------------------------------------------------ animation
  /** anim: ANIM.*; dt seconds; speed (optional, m/s) overrides the speed measured from how the root moves. */
  update(dt, anim = 0, speedIn) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const rp = this.root.position;
    let meas = this.spd, vyMeas = this.vy;
    if (!this.lastPos) this.lastPos = rp.clone();
    else if (dt > 0) {
      const dx = rp.x - this.lastPos.x, dz = rp.z - this.lastPos.z, dy = rp.y - this.lastPos.y;
      const d = Math.hypot(dx, dz);
      if (d < 2.5 && Math.abs(dy) < 2) { meas = d / dt; vyMeas = dy / dt; }
      this.lastPos.copy(rp);
      let dr = this.root.rotation.y - this.lastRy;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      this.turn = damp(this.turn, Math.abs(dr) < 1 ? dr / dt : 0, 8, dt);
    }
    this.lastRy = this.root.rotation.y;
    const moveAnim = anim === ANIM.walk || anim === ANIM.run;
    const upperAnim = anim === ANIM.interact || anim === ANIM.escorted || anim === ANIM.carry || anim === ANIM.swing;
    let target = speedIn != null ? speedIn : Math.min(meas, 11);
    if (moveAnim && target < 0.3) target = anim === ANIM.run ? 4.4 : 1.4; // walking on the spot (previews, a wall)
    const prevSpd = this.spd;
    this.spd = dt > 0 ? damp(this.spd, target, 9, dt) : this.spd;
    if (dt > 0) this.acc = damp(this.acc, (this.spd - prevSpd) / dt, 6, dt);
    this.vy = dt > 0 ? damp(this.vy, vyMeas, 18, dt) : this.vy;
    const moving = moveAnim || (upperAnim && this.spd > 0.45);
    this.move = damp(this.move, moving ? 1 : 0, moving ? 7 : 6, dt);
    const v = Math.max(this.spd, moving ? 0.6 : 0);
    this.runW = damp(this.runW, smooth(2.2, 3.5, v), 6, dt);
    this.sprW = damp(this.sprW, smooth(4.8, 7.4, v), 5, dt);
    const strideWalk = 0.95 + 0.42 * Math.min(v, 2.6), strideRun = 1.1 + 0.48 * v;
    this.stride = lerp(strideWalk, strideRun, this.runW);
    if (this.move > 0.01) this.phase += (Math.PI * 2 * v / this.stride) * dt * (moving ? 1 : this.move);

    // landing: the knees give a little, more after a big fall
    if (this.prevAnim === ANIM.air && anim !== ANIM.air) { this.landT = 0; this.landK = clamp(-this.vy / 7, 0.3, 1); }
    if (anim === ANIM.air && this.prevAnim !== ANIM.air) {
      this.airMove = this.move;
      // the leg that was in front at take-off leads
      this.airLead = Math.cos(this.phase) > 0 ? 0 : 1;
    }
    this.landT += dt;

    // blend weights for the poses layered on top of walking / standing
    const W = this.w;
    const to = (k, on, rate) => { W[k] = damp(W[k], on ? 1 : 0, rate, dt); if (W[k] < 0.002) W[k] = 0; };
    to('sit', anim === ANIM.sit, 9);
    to('air', anim === ANIM.air, 14);
    to('cheer', anim === ANIM.cheer, 9);
    to('stunned', anim === ANIM.stunned, 9);
    to('grabbed', anim === ANIM.grabbed, 10);
    to('interact', anim === ANIM.interact, 9);
    to('escorted', anim === ANIM.escorted, 8);
    to('carry', anim === ANIM.carry || this.heldKind === 'box', 10);
    if (anim === ANIM.swing) { if (this.prevAnim !== ANIM.swing) this.swingT = 0; this.swingT += dt; W.swing = 1; } else to('swing', false, 12);
    if (dt === 0) { for (const k of Object.keys(W)) W[k] = k === 'sit' ? (anim === ANIM.sit ? 1 : 0) : W[k]; }
    if (anim === ANIM.idle) this.lookYaw = damp(this.lookYaw, Math.sin(this.t * 0.37 + this.seed) * 0.4, 2, dt);
    else this.lookYaw = damp(this.lookYaw, 0, 5, dt);
    this.prevAnim = anim;
    this.anim = anim;

    // the pose: walking / standing, then the layers
    const R = this.R, T = this.T;
    this.locomotion(this.L);
    R.set(this.L);
    if (W.sit) { this.poseSit(T); blend(R, T, W.sit, 0, NCH); }
    if (W.air) { this.poseAir(T); blend(R, T, W.air, 0, NCH); }
    if (W.cheer) { this.poseCheer(T); blend(R, T, W.cheer, 0, NCH); }
    if (W.stunned) { this.poseStunned(T); blend(R, T, W.stunned, 0, NCH); }
    if (W.grabbed) { this.poseGrabbed(T); blend(R, T, W.grabbed, 0, NCH); }
    if (W.carry) { T.set(R); this.poseCarry(T); blend(R, T, W.carry, UPPER_FROM, UPPER_TO); }
    if (W.interact) { T.set(R); this.poseInteract(T); blend(R, T, W.interact, UPPER_FROM, UPPER_TO); }
    if (W.escorted) { T.set(R); this.poseEscorted(T); blend(R, T, W.escorted, UPPER_FROM, UPPER_TO); }
    if (W.swing) { T.set(R); this.poseSwing(T); blend(R, T, W.swing, UPPER_FROM, UPPER_TO); }
    this.apply(R);

    // leaning into turns when moving fast
    const bankT = clamp(-this.turn * this.spd * 0.035, -0.22, 0.22) * (anim === ANIM.sit ? 0 : 1);
    this.bank = damp(this.bank, bankT, 6, dt);
    this.leanGroup.rotation.z = this.bank;
    if (this.stars?.visible) this.stars.rotation.y += dt * 5;
    // blink
    this.blinkT -= dt;
    const closed = this.blinkT < 0.11 && this.blinkT > 0;
    this.bones[EYES].scale.y = closed ? 0.1 : 1;
    if (this.blinkT <= 0) this.blinkT = 2 + Math.random() * 3.5;
  }

  /** Two-bone leg IK in the body's frame: the ankle goes to (tx, ty, tz) with the foot pitched by `pitch`. */
  legIK(o, s, tx, ty, tz, pitch) {
    _he.set(o[HRX], o[HRY], o[HRZ], 'YXZ');
    _hip.set(SX[s] * P.hipX, P.hipY - P.hips, 0).applyEuler(_he);
    const hx = o[HX] + _hip.x, hy = o[HY] + _hip.y, hz = o[HZ] + _hip.z;
    const dx = tx - hx, dy = ty - hy, dz = tz - hz;
    const rz = Math.atan2(dx, -dy);
    const rho = Math.hypot(dx, dy);
    const d = clamp(Math.hypot(rho, dz), 0.2, L1 + L2 - 0.002);
    const thd = Math.atan2(dz, rho);
    const knee = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
    const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
    const thighX = -(thd + a);
    const l = LEG[s];
    o[l] = thighX - o[HRX];
    o[l + 1] = -o[HRY] + SX[s] * 0.06; // keep the knee forward, toes out a touch
    o[l + 2] = rz - o[HRZ];
    o[l + 3] = knee;
    o[l + 4] = pitch - thighX - knee;
    o[l + 5] = -rz * 0.6;
  }

  locomotion(o) {
    o.fill(0);
    const t = this.t, mv = this.move, runW = this.runW, spr = this.sprW, ph = this.phase, v = this.spd;
    const beta = lerp(0.61, lerp(0.4, 0.3, spr), runW);
    const D = beta * this.stride * mv;
    const mid = beta * Math.PI;
    // pelvis: the walk rides highest over the standing leg, the run dips into each landing
    const bobWalk = 0.024 * Math.cos(2 * (ph - mid)) - 0.012;
    const bobRun = -0.032 * Math.cos(2 * (ph - mid)) - 0.035 - 0.03 * spr;
    const idle = 1 - mv;
    const ws = Math.sin(t * 0.45 + this.seed * 7) * idle; // weight shift from leg to leg while standing
    const land = this.landT < 0.45 ? this.landK * (this.landT < 0.07 ? this.landT / 0.07 : Math.exp(-(this.landT - 0.07) * 7)) : 0;
    o[HX] = (-0.022 * Math.cos(ph - mid) * (1 - runW) - 0.008 * Math.cos(ph - mid) * runW) * mv + 0.026 * ws;
    o[HY] = P.hips + lerp(bobWalk, bobRun, runW) * mv - 0.012 * Math.abs(ws) - 0.13 * land;
    o[HZ] = 0;
    o[HRX] = lerp(0.03, 0.1 + 0.06 * spr, runW) * mv + 0.12 * land;
    o[HRY] = lerp(0.07, 0.12 + 0.05 * spr, runW) * Math.cos(ph) * mv;
    o[HRZ] = -lerp(0.045, 0.028, runW) * Math.cos(ph - mid) * mv + 0.04 * ws;
    const lean = clamp(this.acc * 0.025, -0.1, 0.14) * mv;
    o[SRX] = lerp(0.02, 0.06 + 0.06 * spr, runW) * mv + lean + 0.16 * land;
    o[SRY] = -o[HRY] * 0.4;
    o[CRX] = lerp(0.01, 0.03, runW) * mv - 0.012 * Math.sin(t * 1.7) * idle + 0.06 * land;
    o[CRY] = -o[HRY] * lerp(1.1, 1.35, runW);
    o[CRZ] = -o[HRZ] * 0.6;
    o[DRX] = -(o[HRX] + o[SRX] + o[CRX]) * 0.75 - 0.1 * land;
    o[DRY] = -(o[HRY] + o[SRY] + o[CRY]) * 0.8 + this.lookYaw;
    o[NRY] = this.lookYaw * 0.3;
    o[DRZ] = -o[CRZ] * 0.5;
    o[CAPEX] = 0.12 + mv * (0.22 + 0.4 * runW) + Math.sin(t * 6) * 0.05 * mv;
    // arms: swing against the legs, bent more when running
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      const fwd = Math.cos(ph + (1 - s) * Math.PI - 0.3); // 1: this arm is forward
      const ampW = (0.14 + 0.09 * Math.min(v, 2)) * mv, ampR = (0.55 + 0.35 * spr) * mv;
      const swing = -lerp(ampW, ampR, runW) * fwd;
      o[a] = swing - 0.04 * idle + Math.sin(t * 1.3 + s) * 0.03 * idle - 0.18 * land;
      o[a + 1] = -SX[s] * 0.2 * runW * mv;
      o[a + 2] = SX[s] * (0.075 + 0.04 * runW - 0.07 * runW * Math.max(0, fwd) * mv + 0.008 * Math.sin(t * 1.7) * idle + 0.12 * land);
      o[a + 3] = -lerp(0.14 + 0.2 * Math.max(0, fwd) * mv, 1.25 + 0.3 * spr + 0.2 * Math.max(0, fwd), runW * mv) - 0.06 * idle - 0.2 * land;
      o[a + 4] = -0.08;
      o[a + 5] = SX[s] * 0.04;
    }
    // legs: where each foot should be, then IK
    for (let s = 0; s < 2; s++) {
      const u = fract((ph + s * Math.PI) / (Math.PI * 2));
      let z, y, pitch;
      if (u < beta) {
        const k = u / beta;
        z = D / 2 - D * k;
        const heel = -0.2 * (1 - smooth(0, 0.18, k)) * (1 - runW);
        const toe = lerp(0.55 * smooth(0.62, 1, k) ** 2, 0.7 * smooth(0.5, 1, k), runW);
        pitch = (heel + toe) * mv;
        y = P.ankleY + (pitch > 0 ? 0.12 * Math.sin(pitch) : 0);
      } else {
        const k = (u - beta) / (1 - beta);
        const zW = -D / 2 + D * smooth(0, 1, k), yW = (0.07 + 0.02 * Math.min(v, 2)) * Math.sin(Math.PI * k ** 0.8);
        const zR = -D / 2 + D * smooth(0.12, 0.95, k) - 0.1 * Math.sin(Math.PI * k), yR = (0.2 + 0.24 * spr) * Math.sin(Math.PI * k ** 0.7);
        z = lerp(zW, zR, runW);
        y = P.ankleY + lerp(yW, yR, runW) * mv + 0.05 * mv * (1 - k) * (1 - runW);
        pitch = lerp(lerp(0.5, -0.15, smooth(0, 0.7, k)), lerp(0.75, 0, smooth(0.2, 0.9, k)) + 0.3 * Math.sin(Math.PI * k), runW) * mv;
      }
      // standing: feet a little apart, one slightly ahead
      const zIdle = s ? 0.035 : -0.02;
      const x = SX[s] * (P.hipX + 0.012 * idle - lerp(0.012, 0.03, runW) * mv);
      this.legIK(o, s, x, lerp(P.ankleY, y, mv), lerp(zIdle, z, mv), pitch);
    }
  }

  poseSit(o) {
    o.fill(0);
    const t = this.t, driver = this.opts.kind === 'driver';
    o[HY] = SIT_HIP + 0.145; o[HZ] = -0.03; o[HRX] = -0.08;
    o[SRX] = 0.05; o[CRX] = 0.05 - 0.012 * Math.sin(t * 1.6);
    o[DRX] = -0.03; o[DRY] = this.lookYaw * 0.6;
    o[CAPEX] = 0.05;
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = driver ? -0.95 : -0.42; o[a + 2] = SX[s] * (driver ? 0.18 : 0.1); o[a + 3] = driver ? -0.75 : -0.78;
      o[a + 4] = -0.1;
      this.legIK(o, s, SX[s] * 0.118, 0.09, 0.4, 0);
    }
  }

  poseAir(o) {
    o.set(this.L);
    const up = clamp(this.vy / 5, -1, 1), tuck = 1 - Math.abs(up), mvA = this.airMove;
    o[HX] = 0; o[HY] = P.hips; o[HRX] = 0.04 - 0.05 * up; o[HRY] = 0; o[HRZ] = 0;
    o[SRX] = 0.06 - 0.1 * up; o[CRX] = 0.02; o[CRY] = 0; o[SRY] = 0;
    o[DRX] = -0.05 + 0.08 * up; o[DRY] = 0;
    o[CAPEX] = 0.3 + 0.6 * Math.max(0, -up);
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = -0.35 - 0.55 * Math.max(0, up) - 0.25 * tuck;
      o[a + 1] = 0;
      o[a + 2] = SX[s] * (0.25 + 0.35 * tuck + 0.55 * Math.max(0, -up));
      o[a + 3] = -0.45;
      const lead = s === this.airLead;
      const fz = mvA * (lead ? 0.17 : -0.2), fy = -(0.79 - 0.3 * tuck - (lead ? 0.08 : 0.02) * mvA);
      _he.set(o[HRX], 0, 0, 'YXZ');
      _hip.set(SX[s] * P.hipX, P.hipY - P.hips, 0).applyEuler(_he);
      const hy = o[HY] + _hip.y;
      this.legIK(o, s, SX[s] * P.hipX, hy + fy, 0.05 + 0.11 * tuck + fz, 0.15 + 0.5 * Math.max(0, up));
    }
  }

  poseCheer(o) {
    o.set(this.L);
    const t = this.t, b = Math.abs(Math.sin(t * 6));
    o[HY] = P.hips - 0.05 * b; o[HRX] = 0; o[SRX] = -0.06; o[DRX] = -0.12;
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = -0.15; o[a + 1] = 0; o[a + 2] = SX[s] * (2.55 + Math.sin(t * 10 + s) * 0.22); o[a + 3] = -0.35;
      this.legIK(o, s, SX[s] * (P.hipX + 0.02), P.ankleY, s ? 0.02 : -0.01, 0);
    }
  }

  poseStunned(o) {
    o.set(this.L);
    const t = this.t;
    o[HY] = P.hips - 0.045; o[HX] = Math.sin(t * 2.6) * 0.03; o[HRZ] = Math.sin(t * 2.6) * 0.05;
    o[SRX] = 0.12 + Math.sin(t * 3) * 0.06; o[CRZ] = Math.sin(t * 3.4) * 0.08;
    o[DRX] = 0.1 + Math.sin(t * 5) * 0.2; o[DRZ] = Math.sin(t * 4) * 0.2;
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = -0.25; o[a + 2] = SX[s] * (0.7 + Math.sin(t * 7 + s * 2) * 0.25); o[a + 3] = -0.5;
      this.legIK(o, s, SX[s] * (P.hipX + 0.03), P.ankleY, s ? 0.04 : -0.03, 0);
    }
  }

  poseGrabbed(o) {
    o.set(this.L);
    const t = this.t;
    o[HY] = P.hips; o[HX] = 0; o[HRX] = 0; o[SRX] = -0.05; o[DRX] = -0.15;
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = -0.1; o[a + 2] = SX[s] * 2.6; o[a + 3] = -0.4 - Math.sin(t * 9 + s) * 0.3;
      const k = Math.sin(t * 9 + s * Math.PI);
      this.legIK(o, s, SX[s] * P.hipX, P.ankleY + 0.12 + 0.1 * Math.max(0, k), 0.05 + 0.12 * k, 0.4);
    }
  }

  poseCarry(o) {
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = -0.6; o[a + 1] = -SX[s] * 0.35; o[a + 2] = SX[s] * 0.2; o[a + 3] = -1.0; o[a + 4] = 0.1; o[a + 5] = -SX[s] * 0.3;
    }
    o[SRX] -= 0.04; o[CRX] -= 0.04; o[CRY] *= 0.3;
  }

  poseInteract(o) {
    const t = this.t;
    o[SRX] += 0.08; o[DRX] = 0.3; o[DRY] = 0; o[CRY] *= 0.2;
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = -0.85 + Math.sin(t * 13 + s * 2) * 0.06; o[a + 1] = -SX[s] * 0.25; o[a + 2] = SX[s] * 0.12; o[a + 3] = -0.9 + Math.sin(t * 11 + s) * 0.08; o[a + 4] = 0.15;
    }
  }

  poseEscorted(o) {
    o[SRX] += 0.08; o[DRX] = 0.25; o[DRY] *= 0.3;
    for (let s = 0; s < 2; s++) {
      const a = ARM[s];
      o[a] = 0.42; o[a + 1] = -SX[s] * 1.25; o[a + 2] = SX[s] * 0.06; o[a + 3] = -1.05; o[a + 4] = 0; o[a + 5] = 0;
    }
  }

  poseSwing(o) {
    const k = smooth(0, 1, Math.min(1, (this.swingT || 0) / 0.3));
    const wind = 1 - k;
    o[CRY] = 0.65 * wind - 0.75 * k; o[SRY] = 0.25 * wind - 0.3 * k; o[SRX] += 0.08;
    const a = ARM[0], b = ARM[1];
    o[a] = lerp(-1.5, -0.9, k); o[a + 1] = lerp(0.6, -0.4, k); o[a + 2] = SX[0] * lerp(1.15, 0.35, k); o[a + 3] = lerp(-1.1, -0.15, k); o[a + 4] = lerp(0.3, -0.3, k);
    o[b] = lerp(-0.9, -0.5, k); o[b + 2] = SX[1] * 0.3; o[b + 3] = -0.8;
  }

  apply(R) {
    const b = this.bones;
    b[HIPS].position.set(R[HX], R[HY], R[HZ]);
    b[HIPS].rotation.set(R[HRX], R[HRY], R[HRZ]);
    b[SPINE].rotation.set(R[SRX], R[SRY], R[SRZ]);
    b[CHEST].rotation.set(R[CRX], R[CRY], R[CRZ]);
    b[NECK].rotation.set(R[NRX], R[NRY], 0);
    b[HEAD].rotation.set(R[DRX], R[DRY], R[DRZ]);
    b[CAPE].rotation.x = R[CAPEX];
    for (let s = 0; s < 2; s++) {
      const a = ARM[s], l = LEG[s];
      b[UARM[s]].rotation.set(R[a], R[a + 1], R[a + 2]);
      b[FARM[s]].rotation.set(R[a + 3], 0, 0);
      b[HAND[s]].rotation.set(R[a + 4], 0, R[a + 5]);
      b[THIGH[s]].rotation.set(R[l], R[l + 1], R[l + 2]);
      b[SHIN[s]].rotation.set(R[l + 3], 0, 0);
      b[FOOT[s]].rotation.set(R[l + 4], 0, R[l + 5]);
    }
  }

  dispose() { this.root.removeFromParent(); this.disposeOwn(); }
}

function blend(R, T, w, from, to) {
  for (let i = from; i < to; i++) R[i] += (T[i] - R[i]) * w;
}

/** Random appearance for pedestrians, generated from a seed so every client sees the same person. */
export function npcAppearance(seed, kind = 'ped') {
  const r = new Rng(seed);
  const free = (list) => list.filter((x) => !x.cost).map((x) => x.id);
  // everyday colours for strangers: the bright cosmetics are for players
  const tops = ['#2f3e46', '#52796f', '#a4161a', '#e9edc9', '#283618', '#bc6c25', '#6d597a', '#f1faee', '#1d3557', '#9c6644', '#264653', '#e5989b', '#3d405b', '#d4a373'];
  const bottoms = ['#2b2d42', '#3d405b', '#495057', '#6c757d', '#1d3557', '#283618', '#7f5539', '#212529', '#adb5bd'];
  const shoes = ['#222222', '#f8f9fa', '#5c4033', '#343a40', '#8d99ae', '#f1faee'];
  if (kind === 'boss') {
    return {
      skin: r.pick(COSMETICS.skin.slice(0, 6)), hair: r.pick(['short', 'none', 'short']), hairColor: r.pick(COSMETICS.hairColor.slice(0, 5)),
      hat: 'none', glasses: r.chance(0.5) ? 'sun' : 'none', top: 'suit', topColor: r.pick(['#222222', '#2b2d42', '#3d405b']), bottom: 'pants',
      bottomColor: '#222222', shoes: '#1a1a1a', acc: 'none',
    };
  }
  if (kind === 'police') {
    return {
      skin: r.pick(COSMETICS.skin.slice(0, 6)), hair: 'short', hairColor: r.pick(COSMETICS.hairColor.slice(0, 4)), hat: 'none',
      glasses: r.chance(0.3) ? 'sun' : 'none', top: 'jacket', topColor: '#1d3557', bottom: 'pants', bottomColor: '#14213d', shoes: '#111111', acc: 'none',
    };
  }
  return {
    skin: r.pick(COSMETICS.skin.slice(0, 6)), hair: r.pick(free(COSMETICS.hair)), hairColor: r.pick(COSMETICS.hairColor.slice(0, 5)),
    hat: r.chance(0.78) ? 'none' : r.pick(['cap', 'beanie', 'headphones']), glasses: r.chance(0.75) ? 'none' : r.pick(['round', 'sun', 'nerd']),
    top: r.pick(['tshirt', 'tshirt', 'hoodie', 'tank', 'jacket', 'tshirt']), topColor: r.pick(tops), bottom: r.pick(['pants', 'pants', 'pants', 'shorts', 'skirt']),
    bottomColor: r.pick(bottoms), shoes: r.pick(shoes), acc: r.chance(0.72) ? 'none' : r.pick(['backpack', 'scarf', 'mustache', 'beard', 'backpack']),
  };
}

/** What you wear in the station: an orange jumpsuit and prison sneakers (hair, face and beard stay yours). */
export function jailOutfit(app) {
  const a = { ...DEFAULT_APPEARANCE, ...app };
  return {
    ...a, top: 'tshirt', topColor: '#d9661f', bottom: 'pants', bottomColor: '#d9661f', shoes: '#e9ecef', hat: 'none',
    glasses: a.glasses === 'round' || a.glasses === 'nerd' ? a.glasses : 'none', acc: a.acc === 'beard' || a.acc === 'mustache' ? a.acc : 'none',
  };
}

export const DRIVER_APPEARANCE = {
  skin: '#c68642', hair: 'none', hairColor: '#2b1b0e', hat: 'none', glasses: 'sun', top: 'suit', topColor: '#141414',
  bottom: 'pants', bottomColor: '#141414', shoes: '#0b0b0b', acc: 'beard',
};
