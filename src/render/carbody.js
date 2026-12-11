// Car bodies: one continuous skin lofted through cross-sections from the tail to the nose (bonnet, windscreen,
// roof, rear window and boot flow into each other, the sides bulge a little and lean in at the windows, the
// wheel arches are cut into the sills), with separate glass, trim and lights, and real tyres and rims.
import * as THREE from 'three';

export const WHEEL_R = 0.34; // tyre radius: the wheel centres sit this high

/**
 * Body shapes (metres; z forward). zR/zF: tail and nose; wz: axles at +-wz; belt: shoulder line at the nose and
 * at the tail; hood: bonnet height at the windscreen and where the nose starts to drop; cowl: foot of the
 * windscreen; roofF/roofB: where the roof starts and ends; roof: its height; deckZ/deck: foot of the rear window
 * and boot height; nose/tail: height of the top of the bumpers; W: half the width; roofW: half the roof's width;
 * flare: how much the arches bulge out.
 */
const BODIES = {
  sedan: { zR: -2.3, zF: 2.36, wz: 1.38, belt: [0.9, 0.95], hood: [0.94, 0.86], cowl: 1.02, roofF: 0.3, roofB: -0.88, roof: 1.43, deckZ: -1.72, deck: 1.0, nose: 0.66, tail: 0.8, W: 0.97, roofW: 0.69, flare: 0.012 },
  coupe: { zR: -2.22, zF: 2.3, wz: 1.36, belt: [0.88, 0.93], hood: [0.92, 0.82], cowl: 0.92, roofF: 0.18, roofB: -0.55, roof: 1.36, deckZ: -1.86, deck: 0.97, nose: 0.62, tail: 0.8, W: 0.97, roofW: 0.66, flare: 0.018 },
  muscle: { zR: -2.36, zF: 2.42, wz: 1.42, belt: [0.94, 0.96], hood: [0.99, 0.95], cowl: 0.72, roofF: 0.02, roofB: -0.82, roof: 1.34, deckZ: -1.5, deck: 1.02, nose: 0.78, tail: 0.84, W: 0.99, roofW: 0.68, flare: 0.035, square: 1 },
  sport: { zR: -2.26, zF: 2.38, wz: 1.36, belt: [0.8, 0.88], hood: [0.86, 0.7], cowl: 0.78, roofF: 0.02, roofB: -0.62, roof: 1.23, deckZ: -1.78, deck: 0.92, nose: 0.55, tail: 0.76, W: 0.99, roofW: 0.62, flare: 0.04 },
  gt: { zR: -2.4, zF: 2.46, wz: 1.42, belt: [0.82, 0.9], hood: [0.88, 0.72], cowl: 0.7, roofF: -0.05, roofB: -0.7, roof: 1.25, deckZ: -1.9, deck: 0.94, nose: 0.56, tail: 0.78, W: 1.0, roofW: 0.63, flare: 0.035 },
  hyper: { zR: -2.32, zF: 2.4, wz: 1.36, belt: [0.72, 0.86], hood: [0.78, 0.6], cowl: 1.12, roofF: 0.42, roofB: -0.38, roof: 1.13, deckZ: -1.6, deck: 0.92, nose: 0.48, tail: 0.74, W: 1.04, roofW: 0.58, flare: 0.05 },
};
const MODEL_BODY = { city: 'sedan', coupe: 'coupe', muscle: 'muscle', sport: 'sport', gt: 'gt', hyper: 'hyper' };
export function bodyPreset(model) { return BODIES[MODEL_BODY[model] || 'sedan']; }

const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Height of the top of the body along its length (side profile). */
function topY(P, z) {
  const noseStart = P.zF - 0.3, tailEnd = P.zR + 0.24;
  if (z >= P.cowl) {
    const hoodEnd = P.hood[1];
    if (z <= noseStart) return lerp(P.hood[0], hoodEnd, (z - P.cowl) / (noseStart - P.cowl));
    const t = Math.min(1, (z - noseStart) / (P.zF - noseStart));
    return hoodEnd + (P.nose - hoodEnd) * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
  }
  if (z >= P.roofF) {
    // windscreen: straight with a rounded joint into the roof
    const u = (z - P.roofF) / (P.cowl - P.roofF);
    return lerp(P.roof, P.hood[0], Math.pow(u, 1.12)) - 0.035 * Math.sin(Math.PI * u) * 0.4;
  }
  if (z >= P.roofB) {
    const m = (P.roofF + P.roofB) / 2, h = (P.roofF - P.roofB) / 2;
    return P.roof + 0.012 * (1 - ((z - m) / h) ** 2) - 0.01;
  }
  if (z >= P.deckZ) {
    const u = (P.roofB - z) / (P.roofB - P.deckZ);
    return lerp(P.roof - 0.01, P.deck, Math.pow(u, 1.25));
  }
  if (z >= tailEnd) return P.deck - 0.02 * (P.deckZ - z) / (P.deckZ - tailEnd);
  const t = Math.min(1, (tailEnd - z) / (tailEnd - P.zR));
  const top = P.deck - 0.02;
  return top + (P.tail - top) * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
}

function kindAt(P, z) {
  if (z >= P.cowl - 0.02) return 'deck';
  if (z >= P.roofF) return 'ws';
  if (z >= P.roofB) return 'roof';
  if (z >= P.deckZ + 0.02) return 'rw';
  return 'deck';
}

/** The right half of the cross-section at z: 14 points from the middle of the floor round to the middle of the top. */
function section(P, z) {
  const W = P.W;
  // plan view: rounded corners at both ends
  const kf = sm(P.zF - 0.55, P.zF, z), kr = sm(P.zR + 0.5, P.zR, z);
  const wS = W * 0.965 * (1 - 0.16 * kf * kf - 0.12 * kr * kr - (P.square ? -0.05 * (kf + kr) : 0));
  let flare = 0;
  for (const wz of [-P.wz, P.wz]) flare = Math.max(flare, P.flare * Math.exp(-(((z - wz) / 0.55) ** 2)));
  const wMax = wS * 1.022 + flare;
  // floor, with the wheel arches cut in
  const ybBase = 0.3 + 0.05 * (sm(P.zF - 0.3, P.zF, z) + sm(P.zR + 0.3, P.zR, z));
  let yb = ybBase;
  for (const wz of [-P.wz, P.wz]) {
    const dz = z - wz, A = WHEEL_R + 0.085;
    if (Math.abs(dz) < A) yb = Math.max(yb, WHEEL_R + Math.sqrt(A * A - dz * dz));
  }
  const top = topY(P, z);
  const kind = kindAt(P, z);
  const beltLine = lerp(P.belt[1], P.belt[0], (z - P.zR) / (P.zF - P.zR));
  // over a low bonnet the wings rise above it round the wheels (sports cars)
  const yBelt = Math.max(Math.min(beltLine, top - 0.03), yb + 0.11);
  // the side panel keeps its own lines; only where an arch reaches up are its points pushed up
  const lift = (y, k) => Math.max(y, yb + k);
  // the glasshouse: its top is the roof (or, over the bonnet and boot, it folds flat onto the deck)
  const g0 = wS * 0.92;
  let wR;
  if (kind === 'roof') wR = P.roofW;
  else if (kind === 'ws') wR = lerp(P.roofW, g0 - 0.02, Math.pow((z - P.roofF) / (P.cowl - P.roofF), 1.5));
  else if (kind === 'rw') wR = lerp(P.roofW, g0 - 0.02, Math.pow((P.roofB - z) / (P.roofB - P.deckZ), 1.5));
  else wR = g0 - 0.02;
  const gh = Math.max(0.0, top - yBelt);
  const rr = Math.min(0.05, gh * 0.25);
  const crown = kind === 'deck' ? 0.026 : 0.03;
  const wB = wS * 0.95;
  return {
    kind,
    pts: [
      [0, yb], [wB * 0.62, yb], [wB * 0.93, yb + 0.012], [wB, yb + 0.05],
      [wMax, lift(ybBase + 0.42 * (yBelt - ybBase), 0.065)], [wS * 0.998, lift(yBelt - 0.065, 0.08)], [wS * 0.982, lift(yBelt - 0.018, 0.095)], [wS * 0.95, yBelt],
      [g0, yBelt + Math.min(0.012, gh * 0.2)], [lerp(g0, wR, 0.55) + (kind === 'deck' ? 0 : 0.012), lerp(yBelt, top, 0.55)], [wR, top - rr],
      [wR - rr * 0.9, top - rr * 0.12], [wR * 0.5, top + crown * 0.78], [0, top + crown],
    ],
  };
}

/** Which material each strip of the skin gets: seg is the index of the strip round the section (0 = floor). */
function slotOf(P, kind, z, seg, variant) {
  if (seg <= 1) return 'dark';
  if (seg <= 6) {
    if (variant === 'police' && seg >= 3 && Math.abs(z) < P.wz - 0.42) return 'paint2';
    return 'paint';
  }
  if (kind === 'deck') return 'paint';
  if (seg === 7) return 'dark'; // rubber trim at the foot of the windows
  if (seg <= 9) {
    if (kind === 'rw') return 'paint'; // a broad rear pillar
    if (kind === 'roof' && Math.abs(z - (P.roofF + P.roofB) / 2 + 0.06) < 0.05) return 'dark'; // middle pillar
    return 'glass';
  }
  if (kind === 'roof') return seg === 10 ? 'paint' : variant === 'police' ? 'paint2' : 'paint';
  return seg === 10 ? 'paint' : 'glass';
}

/**
 * The skin as one geometry per material. Quads of the same material share vertices (smooth), different
 * materials don't (crisp edges between paint, glass and trim).
 */
export function loftBody(P, variant = 'plain') {
  // evenly spaced sections (uneven ones show up as ripples in the paint), the window edges snapped onto them,
  // a few more where nose and tail curve away
  const n = Math.round((P.zF - P.zR) / 0.06);
  let Z = [];
  for (let i = 0; i <= n; i++) Z.push(P.zR + ((P.zF - P.zR) * i) / n);
  for (const k of [P.cowl, P.roofF, P.roofB, P.deckZ]) {
    let bi = 0;
    for (let i = 0; i <= n; i++) if (Math.abs(Z[i] - k) < Math.abs(Z[bi] - k)) bi = i;
    if (bi > 0 && bi < n) Z[bi] = k;
  }
  Z.push(P.zR + 0.02, P.zR + 0.04, P.zF - 0.02, P.zF - 0.04);
  Z = Z.sort((a, b) => a - b).filter((z, i, a) => i === 0 || z - a[i - 1] > 0.01);
  const S = Z.map((z) => section(P, z));
  const K = S[0].pts.length;
  const out = {};
  const slotData = (slot) => (out[slot] ||= { pos: [], idx: [], map: new Map() });
  const vert = (slot, i, j, side) => {
    const d = slotData(slot), key = (i * K + j) * 2 + (side > 0 ? 1 : 0);
    let v = d.map.get(key);
    if (v === undefined) {
      const [x, y] = S[i].pts[j];
      v = d.pos.length / 3;
      d.pos.push(x * side, y, Z[i]);
      d.map.set(key, v);
    }
    return v;
  };
  for (let i = 0; i < Z.length - 1; i++) {
    const zm = (Z[i] + Z[i + 1]) / 2, kind = kindAt(P, zm);
    for (let j = 0; j < K - 1; j++) {
      const slot = slotOf(P, kind, zm, j, variant);
      for (const side of [1, -1]) {
        const a = vert(slot, i, j, side), b = vert(slot, i, j + 1, side), c = vert(slot, i + 1, j + 1, side), d = vert(slot, i + 1, j, side);
        const I = out[slot].idx;
        if (side > 0) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
      }
    }
  }
  // the bumpers' faces: fans over the end sections, bulging out a little
  for (const [i, dir] of [[0, -1], [Z.length - 1, 1]]) {
    const pts = S[i].pts;
    for (const side of [1, -1]) {
      const d = slotData('paint');
      const cy = pts.reduce((s, p) => s + p[1], 0) / K;
      const c = d.pos.length / 3;
      d.pos.push(0, cy, Z[i] + dir * 0.045);
      const ring = pts.map(([x, y]) => { const v = d.pos.length / 3; d.pos.push(x * side, y, Z[i]); return v; });
      for (let j = 0; j < K - 1; j++) {
        const tri = [c, ring[j], ring[j + 1]];
        // outward = along dir
        const flip = (side > 0) !== (dir > 0);
        d.idx.push(...(flip ? [tri[0], tri[2], tri[1]] : tri));
      }
    }
  }
  const geos = {};
  for (const [slot, d] of Object.entries(out)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    g.setIndex(d.idx);
    g.computeVertexNormals();
    geos[slot] = g;
  }
  return geos;
}

/** Where the skin is at (z, height y) on the side: its half width there (for parts stuck to the body). */
export function sideX(P, z, y) {
  const pts = section(P, z).pts;
  for (let j = 3; j < 8; j++) {
    const [x0, y0] = pts[j], [x1, y1] = pts[j + 1];
    if (y >= y0 && y <= y1) return lerp(x0, x1, (y - y0) / Math.max(1e-6, y1 - y0));
  }
  return pts[4][0];
}
export { topY as bodyTopY };

/** Height of the skin's top at (x, z): on the bonnet, roof or boot, off the middle line. */
export function surfaceY(P, z, x) {
  const pts = section(P, z).pts, ax = Math.abs(x);
  for (let j = 12; j >= 7; j--) {
    const [x0, y0] = pts[j + 1], [x1, y1] = pts[j];
    if (ax >= x0 && ax <= x1) return lerp(y0, y1, (ax - x0) / Math.max(1e-6, x1 - x0));
  }
  return pts[13][1];
}

// ------------------------------------------------------------------------------------------------ wheels
/** Tyre (lathe: rounded shoulders, bulging sidewalls) around the x axis. */
export function tyreGeometry() {
  const r = WHEEL_R, w = 0.125;
  const prof = [
    [0.222, -w + 0.012], [0.262, -w], [0.3, -w + 0.004], [r - 0.012, -w + 0.022], [r - 0.002, -w + 0.05], [r, -0.03],
    [r, 0.03], [r - 0.002, w - 0.05], [r - 0.012, w - 0.022], [0.3, w - 0.004], [0.262, w], [0.222, w - 0.012],
  ].map(([a, b]) => new THREE.Vector2(a, b));
  const g = new THREE.LatheGeometry(prof, 30);
  g.rotateZ(Math.PI / 2);
  return g;
}

/** The parts of a rim whose face looks towards side (+1: +x). Calls put(slot, geometry, x, y, z, rot). */
export function rimParts(put, side, x, y, z) {
  const s = side;
  const barrel = new THREE.CylinderGeometry(0.222, 0.222, 0.2, 24, 1, true); barrel.rotateZ(Math.PI / 2);
  put('dark', barrel, x, y, z);
  const back = new THREE.CylinderGeometry(0.2, 0.2, 0.012, 24); back.rotateZ(Math.PI / 2);
  put('dark', back, x + s * 0.035, y, z);
  const lip = new THREE.TorusGeometry(0.208, 0.013, 6, 30); lip.rotateY(Math.PI / 2);
  put('rim', lip, x + s * 0.083, y, z);
  for (let k = 0; k < 5; k++) {
    const sp = new THREE.BoxGeometry(0.028, 0.168, 0.048);
    sp.translate(0, 0.1, 0);
    put('rim', sp, x + s * 0.072, y, z, [(k / 5) * Math.PI * 2, 0, 0]);
  }
  const hub = new THREE.CylinderGeometry(0.055, 0.06, 0.05, 16); hub.rotateZ(Math.PI / 2);
  put('rim', hub, x + s * 0.075, y, z);
  const cap = new THREE.CylinderGeometry(0.03, 0.03, 0.012, 12); cap.rotateZ(Math.PI / 2);
  put('dark', cap, x + s * 0.1, y, z);
}
