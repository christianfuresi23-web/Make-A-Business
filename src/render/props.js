// Reusable scenery: van, cars, trees, lamps, benches, fountain...
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, glow, textTexture, basic } from './materials.js';
import { compactGroup } from './batch.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { WHEEL_R, bodyPreset, loftBody, sideX, bodyTopY, surfaceY, tyreGeometry, rimParts } from './carbody.js';
import { patchCarPaint, patchTyre, carSeams } from './surfaces.js';
export { WHEEL_R };

const G = {};
const geo = (k, make) => G[k] || (G[k] = make());

function mesh(parent, geometry, material, x = 0, y = 0, z = 0, rot = null, cast = true) {
  const m = new THREE.Mesh(geometry, typeof material === 'string' ? toon(material) : material);
  m.position.set(x, y, z);
  if (rot) m.rotation.set(...rot);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function wheels(g, xs, zs, r = 0.42, y = 0.42) {
  const wGeo = geo(`wheel${r}`, () => new THREE.CylinderGeometry(r, r, 0.32, 14));
  const hubGeo = geo(`hub${r}`, () => new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.34, 10));
  const list = [];
  for (const x of xs) for (const z of zs) {
    const w = mesh(g, wGeo, '#1b1b1f', x, y, z, [0, 0, Math.PI / 2]);
    mesh(w, hubGeo, '#c9ced6', 0, 0, 0, null, false);
    list.push(w);
  }
  return list;
}

/**
 * The van that drives the players around. +z is the front; the sliding door is on the right (-x) side.
 * It has a real interior (benches, light) so players can walk in when it is parked with the door open.
 * userData: { wheels, door, doorZ } - open the door with door.position.z = doorZ - open * 1.55.
 */
export function makeVan() {
  const g = new THREE.Group();
  g.name = 'van';
  const body = '#23407a', inner = '#7d8193', stripe = '#ffd23f';
  const paint = paintMat(body);
  const B = (w, h, d) => geo(`vb${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
  // chassis and floor
  mesh(g, B(2.1, 0.36, 5.5), '#1f2033', 0, 0.36, -0.05);
  mesh(g, B(2.0, 0.07, 4.1), '#3d4152', 0, 0.565, -0.75, null, false);
  // the load box: painted panels with rounded corner posts, a high roof with rounded edges
  mesh(g, geo('vanRoof2', () => new RoundedBoxGeometry(2.26, 0.24, 4.36, 4, 0.11)), paint, 0, 2.6, -0.68);
  mesh(g, B(0.1, 1.95, 4.12), paint, 1.05, 1.55, -0.74);
  mesh(g, B(0.1, 1.95, 2.5), paint, -1.05, 1.55, -1.55);
  mesh(g, B(0.1, 1.95, 0.16), paint, -1.05, 1.55, 1.24);
  mesh(g, B(0.1, 0.24, 1.5), paint, -1.05, 2.45, 0.45);
  mesh(g, B(2.0, 1.95, 0.1), paint, 0, 1.55, -2.75);
  for (const sx of [-1, 1]) mesh(g, geo('vanPost', () => new THREE.CylinderGeometry(0.11, 0.11, 2.05, 16)), paint, sx * 1.0, 1.55, -2.7);
  mesh(g, B(0.03, 1.7, 0.03), '#15161f', 0, 1.5, -2.81, null, false);
  // rear doors: panel lines, handles, windows
  mesh(g, B(0.02, 0.06, 0.04), '#c9ced6', 0.12, 1.35, -2.82, null, false);
  for (const sx of [-1, 1]) mesh(g, B(0.7, 0.45, 0.02), CAR_GLASS, sx * 0.48, 2.05, -2.81, null, false);
  // interior lining, partition behind the cab, light strip, benches
  mesh(g, B(0.03, 1.8, 4.0), inner, 0.985, 1.5, -0.75, null, false);
  mesh(g, B(0.03, 1.8, 2.4), inner, -0.985, 1.5, -1.55, null, false);
  mesh(g, B(1.94, 1.8, 0.03), inner, 0, 1.5, -2.685, null, false);
  mesh(g, B(1.94, 0.03, 4.0), '#a3a7b6', 0, 2.47, -0.75, null, false);
  mesh(g, B(2.0, 1.95, 0.08), '#22232f', 0, 1.55, 1.32);
  mesh(g, B(1.0, 0.5, 0.02), '#1a2a3a', 0, 1.95, 1.27, null, false);
  mesh(g, B(0.14, 0.03, 3.0), glow('#fff3cf', 0.55), 0, 2.45, -0.8, null, false);
  for (const [x, z0, z1, back] of [[0.7, -2.6, 1.1, 0.95], [-0.7, -2.6, -0.45, -0.95]]) {
    const len = z1 - z0, zc = (z0 + z1) / 2;
    mesh(g, B(0.44, 0.38, len), '#2b2d38', x, 0.79, zc);
    mesh(g, B(0.44, 0.1, len), '#8d5524', x, 1.03, zc);
    mesh(g, B(0.08, 0.6, len), '#8d5524', back, 1.35, zc);
  }
  // the cab: one rounded shell (short bonnet, raked windscreen) in the body colour
  const [capsGeo, skinGeo] = geo('vanCab', vanCab);
  mesh(g, capsGeo, paint);
  mesh(g, skinGeo, paint);
  // windscreen on the slope, side windows that follow it, the dark trim round them
  const ws = mesh(g, geo('vanWs', () => new THREE.BoxGeometry(1.86, 1.02, 0.03)), CAR_GLASS, 0, 2.08, 2.43, [-0.625, 0, 0], false);
  ws.position.set(0, 2.065 + 0.585 * 0.075, 2.4 + 0.811 * 0.075);
  for (const side of [-1, 1]) {
    mesh(g, geo(`vanSideWin${side}`, () => vanSideWindow(-side)), CAR_GLASS, side * 1.106, 0, 0, [0, side * Math.PI / 2, 0], false);
    // mirror on an arm, headlight lens with its LED, tail light, wheel arch
    mesh(g, B(0.22, 0.05, 0.05), CAR_DARK, side * 1.2, 1.72, 2.62, null, false);
    mesh(g, geo('vanMirror2', () => new RoundedBoxGeometry(0.08, 0.32, 0.22, 2, 0.03)), CAR_DARK, side * 1.32, 1.86, 2.6);
    mesh(g, geo('vanHead', () => new RoundedBoxGeometry(0.46, 0.24, 0.08, 3, 0.04)), CAR_LENS, side * 0.68, 1.12, 3.58, null, false);
    mesh(g, geo('vanLed', () => new THREE.BoxGeometry(0.3, 0.04, 0.02)), CAR_LED, side * 0.68, 1.06, 3.625, null, false);
    mesh(g, geo('vanTail2', () => new RoundedBoxGeometry(0.16, 0.5, 0.06, 2, 0.025)), CAR_TAIL, side * 0.93, 1.3, -2.83, null, false);
    for (const z of [-1.8, 2.3]) mesh(g, geo('vanArch', () => new THREE.CylinderGeometry(0.56, 0.56, 0.16, 20, 1, true, 0, Math.PI).rotateZ(Math.PI / 2)), CAR_DARK, side * 1.06, 0.42, z, null, false);
  }
  // grille, bumpers in dark plastic, a step under the side door
  mesh(g, geo('vanGrille', () => new RoundedBoxGeometry(0.8, 0.26, 0.06, 2, 0.03)), CAR_DARK, 0, 1.13, 3.58, null, false);
  mesh(g, geo('vanBumperF', () => new RoundedBoxGeometry(2.2, 0.3, 0.3, 3, 0.1)), CAR_DARK, 0, 0.62, 3.52);
  mesh(g, geo('vanBumperR', () => new RoundedBoxGeometry(2.16, 0.28, 0.26, 3, 0.09)), CAR_DARK, 0, 0.6, -2.85);
  mesh(g, B(1.2, 0.06, 0.36), '#2b2d33', -1.0, 0.5, 0.45);
  mesh(g, B(0.4, 0.14, 0.02), CAR_PLATE, 0, 0.62, -3.0, null, false);
  // yellow stripe and the M.A.B. logo on both sides
  mesh(g, B(0.02, 0.22, 4.0), stripe, 1.105, 1.35, -0.75, null, false);
  mesh(g, B(0.02, 0.22, 2.4), stripe, -1.105, 1.35, -1.55, null, false);
  const tex = textTexture(['M.A.B.', 'TRANSPORTS'], { w: 512, h: 256, bg: null, fg: '#e3b93c', size: 76 });
  const decalMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const decalL = new THREE.Mesh(geo('vanDecal', () => new THREE.PlaneGeometry(2.4, 1.2)), decalMat);
  decalL.position.set(1.115, 1.95, -0.6); decalL.rotation.y = Math.PI / 2; g.add(decalL);
  const decalR = new THREE.Mesh(geo('vanDecalR', () => new THREE.PlaneGeometry(1.9, 0.95)), decalMat);
  decalR.position.set(-1.115, 2.0, -1.55); decalR.rotation.y = -Math.PI / 2; g.add(decalR);
  // the sliding door (moves back along the outside of the van)
  const door = mesh(g, geo('vanDoor2', () => new THREE.BoxGeometry(0.08, 1.82, 1.56)), paint, -1.14, 1.46, 0.45);
  mesh(door, geo('vanHandle', () => new THREE.BoxGeometry(0.06, 0.06, 0.3)), '#c9ced6', -0.06, 0.1, 0.5, null, false);
  mesh(door, geo('vanDoorStripe', () => new THREE.BoxGeometry(0.02, 0.22, 1.56)), stripe, -0.05, -0.11, 0, null, false);
  mesh(door, geo('vanDoorWin', () => new THREE.BoxGeometry(0.02, 0.5, 0.9)), CAR_GLASS, -0.05, 0.55, 0.1, null, false);
  const wl = vanWheels(g, [-1.0, 1.0], [-1.8, 2.3]);
  const out = compactGroup(g, { keep: [door, ...wl] });
  out.name = 'van';
  out.userData.wheels = wl;
  out.userData.door = door;
  out.userData.doorZ = 0.45;
  return out;
}

/** The van's cab as [caps, skin]: a side profile (bonnet, raked windscreen, roof) extruded across with rounded edges. */
function vanCab() {
  const r = 0.1; // the bevel grows the outline by this much, so the profile is drawn that much inside
  const P = [[1.3, 0.55], [3.38, 0.55], [3.5, 0.7], [3.5, 1.3], [3.3, 1.5], [2.8, 1.58], [2.05, 2.55], [1.85, 2.66], [1.3, 2.66]];
  const shape = new THREE.Shape();
  P.forEach(([z, y], i) => {
    const zz = z === 1.3 ? z : z - r * 0.9, yy = Math.min(Math.max(y, 0.55 + r), 2.66 - r);
    if (i === 0) shape.moveTo(zz, yy); else shape.lineTo(zz, yy);
  });
  const geoAll = new THREE.ExtrudeGeometry(shape, { depth: 2.2 - 2 * 0.12, bevelEnabled: true, bevelThickness: 0.12, bevelSize: r, bevelSegments: 4, curveSegments: 6 });
  geoAll.translate(0, 0, -(2.2 - 2 * 0.12) / 2);
  geoAll.rotateY(-Math.PI / 2);
  // caps (the flat sides) keep flat normals; the skin round the profile is smoothed (rounded edges)
  const pos = geoAll.attributes.position.array;
  const split = (grp) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos.slice(grp.start * 3, (grp.start + grp.count) * 3), 3));
    return out;
  };
  const [g0, g1] = geoAll.groups;
  const caps = split(g0);
  caps.computeVertexNormals();
  const skin = mergeVertices(split(g1), 1e-4);
  skin.computeVertexNormals();
  return [caps, skin];
}

/** A cab side window whose front edge follows the windscreen (in the z/y plane, seen from outside on +x). */
function vanSideWindow(m) {
  const s = new THREE.Shape();
  s.moveTo(m * 1.45, 1.68); s.lineTo(m * 2.6, 1.68); s.lineTo(m * 2.05, 2.44); s.lineTo(m * 1.45, 2.44); s.closePath();
  const g = new THREE.ShapeGeometry(s);
  return g;
}

/** Van wheels: lathe tyres with rounded shoulders and five-spoke rims (each a group that rolls about x). */
function vanWheels(g, xs, zs) {
  const k = 0.42 / WHEEL_R;
  const list = [];
  for (const x of xs) for (const z of zs) {
    const w = new THREE.Group();
    w.position.set(x, 0.42, z);
    const parts = {};
    const put = collector(parts);
    const side = x > 0 ? 1 : -1;
    put('tyre', geo('carTyre3', tyreGeometry), 0, 0, 0);
    rimParts(put, side, 0, 0, 0);
    for (const [slot, geos] of Object.entries(parts)) {
      const m = new THREE.Mesh(geo(`vanWheel|${slot}|${side}`, () => mergeGeometries(geos)), SLOT_MAT[slot]);
      m.scale.setScalar(k);
      m.castShadow = slot === 'tyre';
      w.add(m);
    }
    g.add(w);
    list.push(w);
  }
  return list;
}

// what cars on a real street are painted: mostly white, greys and black, some blues and reds
const CAR_COLORS = ['#f2f2f0', '#eeeeec', '#c9ccd1', '#a7adb4', '#7d848c', '#3a3f45', '#17191c', '#1b1d21', '#1f3b63', '#3f6596', '#8c1c22', '#b3262e', '#2e4a3a', '#b8a58a', '#5b2a3a'];

// ---- cars: lofted bodies (see carbody.js), shared geometries and cached materials
const carMats = new Map();
/** model: the car body whose panel gaps (doors, bonnet, boot) the paint shows; none for the van (grime only). */
function paintMat(color, irid = false, model = null) {
  const k = `${color}|${irid}|${model}`;
  let m = carMats.get(k);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });
    if (irid) { m.iridescence = 1; m.iridescenceIOR = 1.6; m.iridescenceThicknessMinimum = 200; m.iridescenceThicknessMaximum = 900; }
    patchCarPaint(m, model ? carSeams(bodyPreset(model), model === 'city') : null);
    carMats.set(k, m);
  }
  return m;
}
const CAR_GLASS = new THREE.MeshPhysicalMaterial({ color: '#0b1622', metalness: 0.3, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.4 });
const CAR_DARK = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.55, metalness: 0.2 });
const CAR_TYRE = patchTyre(new THREE.MeshStandardMaterial({ color: '#16161a', roughness: 0.85 }));
const CAR_RIM = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.95, roughness: 0.22, envMapIntensity: 1.2 });
const CAR_LED = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8f6ff').multiplyScalar(1.6), toneMapped: false });
const CAR_TAIL = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff1e3c').multiplyScalar(1.4), toneMapped: false });
const CAR_LENS = new THREE.MeshPhysicalMaterial({ color: '#cfd8e3', metalness: 0.6, roughness: 0.12, clearcoat: 1, envMapIntensity: 1.5 });
const CAR_PLATE = new THREE.MeshStandardMaterial({ color: '#f1f1ec', roughness: 0.5 });

// slot name -> material for a car; 'paint' and 'paint2' (roof and doors on police cars) depend on the car
const SLOT_MAT = { glass: CAR_GLASS, dark: CAR_DARK, tyre: CAR_TYRE, rim: CAR_RIM, led: CAR_LED, tail: CAR_TAIL, lens: CAR_LENS, plate: CAR_PLATE };

/** Puts geometries tagged by slot into parts[slot] (moved by x, y, z and rotated by rot). */
function collector(parts) {
  return (slot, geometry, x = 0, y = 0, z = 0, rot = null) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0])));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(m);
    (parts[slot] ||= []).push(g);
  };
}

/** Builds the pieces of a car tagged by slot, then merges each slot into one geometry (cached per body and variant). */
function carSlots(variant, wheelsIn, model) {
  const P = bodyPreset(model);
  const key = `${variant}|${wheelsIn}|${model || 'city'}`;
  if (geo.cache?.[key]) return geo.cache[key];
  const parts = {};
  const put = collector(parts);
  for (const [slot, g] of Object.entries(loftBody(P, variant))) put(slot, g);
  const RB = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);
  const W = P.W;
  // nose: headlights (lens and a daytime LED strip), grille, intake, number plate
  const zH = P.zF - 0.13, yH = bodyTopY(P, zH) - 0.075;
  for (const side of [-1, 1]) {
    const xH = side * W * 0.6;
    put('lens', RB(0.4, 0.085, 0.2, 0.035), xH, yH, zH, [0.12, -0.42 * side, 0]);
    put('led', RB(0.32, 0.016, 0.05, 0.007), xH + side * 0.01, yH - 0.045, zH + 0.075, [0.12, -0.42 * side, 0]);
    const zT = P.zR + 0.1, yT = (bodyTopY(P, P.zR + 0.25) + P.tail) / 2;
    put('tail', RB(0.42, 0.085, 0.16, 0.03), side * W * 0.62, yT, zT, [0, 0.4 * side, 0]);
    // mirrors on stalks at the foot of the windscreen, door handles
    const yM = bodyTopY(P, P.cowl - 0.15) - 0.06, xM = sideX(P, P.cowl - 0.15, yM - 0.06);
    put('paint', RB(0.17, 0.1, 0.12, 0.035), side * (xM + 0.1), yM, P.cowl - 0.15);
    put('dark', new THREE.BoxGeometry(0.1, 0.025, 0.05), side * (xM + 0.03), yM - 0.02, P.cowl - 0.15);
    const yD = Math.min(P.belt[0], P.belt[1]) - 0.09;
    for (const zD of model === 'city' || !model ? [0.05, -0.82] : [-0.32]) put('dark', RB(0.02, 0.024, 0.13, 0.008), side * (sideX(P, zD, yD) + 0.008), yD, zD);
  }
  put('dark', RB(W * 0.95, 0.13, 0.1, 0.035), 0, P.nose - 0.12, P.zF + 0.0);
  put('dark', RB(W * 1.1, 0.085, 0.08, 0.03), 0, 0.42, P.zF - 0.015);
  put('plate', new THREE.BoxGeometry(0.46, 0.11, 0.015), 0, P.nose - 0.25, P.zF + 0.04);
  put('tail', RB(W * 0.6, 0.018, 0.03, 0.007), 0, (bodyTopY(P, P.zR + 0.25) + P.tail) / 2 + 0.035, P.zR + 0.02);
  put('plate', new THREE.BoxGeometry(0.46, 0.11, 0.015), 0, P.tail - 0.16, P.zR - 0.045);
  put('dark', RB(W * 1.3, 0.1, 0.14, 0.035), 0, 0.36, P.zR + 0.02);
  if (variant === 'taxi') for (let k = 0; k < 7; k++) for (const side of [-1, 1]) {
    const z = -0.85 + k * 0.26, y = Math.min(P.belt[0], P.belt[1]) - 0.17;
    if (k % 2 === 0) put('dark', new THREE.BoxGeometry(0.012, 0.07, 0.26), side * (sideX(P, z, y) + 0.004), y, z);
  }
  if (wheelsIn) for (const x of [-1, 1]) for (const z of [-P.wz, P.wz]) wheelParts(put, x, x * (W - 0.135), WHEEL_R, z);
  const out = {};
  for (const [slot, list] of Object.entries(parts)) { out[slot] = mergeGeometries(list); out[slot].computeBoundingSphere(); for (const g of list) g.dispose(); }
  (geo.cache ||= {})[key] = out;
  return out;
}

function wheelParts(put, side, x, y, z) {
  put('tyre', geo('carTyre3', tyreGeometry), x, y, z);
  rimParts(put, side, x, y, z);
}

/** One spinning wheel (its rim facing side: -1 or 1), for cars that steer. */
function wheelGroup(side) {
  geo.cache ||= {};
  const key = `wheelOnly${side}`;
  if (!geo.cache[key]) {
    const parts = {};
    wheelParts(collector(parts), side, 0, 0, 0);
    geo.cache[key] = Object.fromEntries(Object.entries(parts).map(([k, l]) => [k, mergeGeometries(l)]));
  }
  const w = new THREE.Group();
  for (const [slot, g] of Object.entries(geo.cache[key])) { const m = new THREE.Mesh(g, SLOT_MAT[slot]); m.castShadow = true; w.add(m); }
  return w;
}

/**
 * A sleek cartoon sports car (z forward). opts: { police, taxi, iridescent, wheels: 'dynamic' }.
 * userData: { wheels (spinning wheels when dynamic), lightR/lightB (police), paint }
 */
export function makeCar(color = null, opts = {}) {
  if (typeof opts === 'boolean') opts = { police: opts };
  const variant = opts.police ? 'police' : opts.taxi ? 'taxi' : 'plain';
  const dynamic = opts.wheels === 'dynamic';
  const model = opts.police || opts.taxi ? 'city' : opts.model || 'city';
  const P = bodyPreset(model);
  const slots = carSlots(variant, !dynamic, model);
  const g = new THREE.Group();
  const c = opts.police ? '#f4f6fb' : opts.taxi ? '#ffcc00' : color || CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
  const irid = opts.iridescent ?? false;
  const paint = paintMat(c, irid, model);
  for (const [slot, gg] of Object.entries(slots)) {
    const mat = slot === 'paint' ? paint : slot === 'paint2' ? paintMat('#1d3557', false, model) : SLOT_MAT[slot];
    const m = new THREE.Mesh(gg, mat);
    m.castShadow = slot !== 'led' && slot !== 'tail';
    m.receiveShadow = true;
    g.add(m);
  }
  if (opts.police) {
    const bar = new THREE.Group(); bar.position.set(0, P.roof + 0.09, (P.roofF + P.roofB) / 2); g.add(bar);
    bar.add(new THREE.Mesh(geo('copBase', () => new RoundedBoxGeometry(1.15, 0.06, 0.3, 2, 0.025)), CAR_DARK));
    const lr = new THREE.Mesh(geo('copR2', () => new RoundedBoxGeometry(0.5, 0.14, 0.28, 2, 0.05)), glow('#ff2d2d', 1.6).clone());
    const lb = new THREE.Mesh(geo('copB2', () => new RoundedBoxGeometry(0.5, 0.14, 0.28, 2, 0.05)), glow('#2d6bff', 1.6).clone());
    lr.position.set(-0.28, 0.07, 0); lb.position.set(0.28, 0.07, 0);
    bar.add(lr, lb);
    g.userData.lightR = lr; g.userData.lightB = lb;
  }
  if (opts.taxi) {
    const tex = textTexture(['TAXI'], { w: 256, h: 96, bg: '#1d2126', fg: '#f2c230', border: '#f2c230', radius: 12 });
    const sign = new THREE.Mesh(geo('taxiSign', () => new RoundedBoxGeometry(0.7, 0.24, 0.3, 2, 0.06)), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(0, P.roof + 0.15, (P.roofF + P.roofB) / 2);
    g.add(sign);
  }
  const kit = opts.model && !opts.police && !opts.taxi ? addModelKit(g, opts.model, P) : {};
  if (opts.tune) addCarMods(g, opts.tune, kit.wing, P);
  const wheels = [];
  if (dynamic) {
    for (const side of [-1, 1]) for (const z of [-P.wz, P.wz]) {
      const w = wheelGroup(side);
      w.position.set(side * (P.W - 0.135), WHEEL_R, z);
      // spin around the axle first, then steer around the vertical: with the default XYZ order the
      // steering angle was applied before the spin and the front wheels wobbled like a coin
      w.rotation.order = 'YXZ';
      w.userData.front = z > 0;
      g.add(w);
      wheels.push(w);
    }
  }
  g.userData.wheels = wheels;
  g.userData.paint = paint;
  g.name = opts.police ? 'policeCar' : 'car';
  return g;
}

let glowTex = null;
/** A soft oval of light (white: the material colour tints it). */
function underglowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 224;
  const g = c.getContext('2d');
  g.translate(64, 112); g.scale(1, 1.75);
  const grd = g.createRadialGradient(0, 0, 10, 0, 0, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.75)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(-64, -64, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

/** Visible tuning: spoiler (speed), exhausts and bonnet scoop (acceleration), front splitter (brakes), neon underglow (drift). */
/** The slope of the body's top at z, as a rotation about x for a part lying on it. */
const slopeAt = (P, z) => -Math.atan2(bodyTopY(P, z + 0.05) - bodyTopY(P, z - 0.05), 0.1);

/** Parts that come with a model: stripes and scoop (muscle), wings, ducktail, side skirts and intakes. */
function addModelKit(g, model, P) {
  const carbon = new THREE.MeshStandardMaterial({ color: '#1b1b22', roughness: 0.35, metalness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: '#f8f9fa', roughness: 0.3 });
  const add = (geometry, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  const onTop = (z, lift = 0.006) => bodyTopY(P, z) + 0.026 + lift; // just above the crowned middle of the body
  const out = { wing: false };
  if (model === 'coupe') add(geo('lip2', () => new THREE.BoxGeometry(1.4, 0.035, 0.16)), carbon, 0, onTop(P.zR + 0.3, 0.02), P.zR + 0.3, slopeAt(P, P.zR + 0.3) - 0.12);
  if (model === 'muscle') {
    // twin stripes over bonnet, roof and boot: ribbons lying on the body
    const pos = [], idx = [];
    // bonnet, roof and boot (not across the glass)
    for (const x of [-0.16, 0.16]) for (const [z0, z1] of [[P.cowl + 0.05, P.zF - 0.3], [P.roofB + 0.04, P.roofF - 0.04], [P.zR + 0.25, P.deckZ - 0.04]]) {
      const base = pos.length / 3, n = Math.max(2, Math.round((z1 - z0) / 0.05));
      for (let k = 0; k <= n; k++) { const z = z0 + ((z1 - z0) * k) / n; pos.push(x - 0.065, surfaceY(P, z, x - 0.065) + 0.006, z, x + 0.065, surfaceY(P, z, x + 0.065) + 0.006, z); }
      for (let k = 0; k < n; k++) { const a = base + k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const rib = new THREE.BufferGeometry();
    rib.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    rib.setIndex(idx);
    rib.computeVertexNormals();
    add(rib, white, 0, 0, 0);
    add(geo('scoopBig2', () => new RoundedBoxGeometry(0.56, 0.12, 0.6, 2, 0.04)), carbon, 0, onTop(1.25, 0.03), 1.25, slopeAt(P, 1.25));
  }
  if (model === 'sport' || model === 'hyper') {
    const big = model === 'hyper', z = P.zR + 0.32;
    for (const x of [-0.58, 0.58]) add(geo('kitPost2', () => new THREE.BoxGeometry(0.05, 0.3, 0.12)), carbon, x, bodyTopY(P, z) + 0.12, z);
    add(geo(big ? 'kitWingBig' : 'kitWing', () => new RoundedBoxGeometry(big ? 2.0 : 1.75, 0.06, big ? 0.55 : 0.4, 2, 0.02)), carbon, 0, bodyTopY(P, z) + 0.28, z - 0.05, -0.12);
    out.wing = true;
  }
  if (model === 'gt') add(geo('ducktail2', () => new THREE.BoxGeometry(1.5, 0.06, 0.26)), carbon, 0, onTop(P.zR + 0.28, 0.03), P.zR + 0.28, 0.3);
  if (model === 'gt' || model === 'hyper') {
    for (const x of [-1, 1]) add(geo('skirt2', () => new THREE.BoxGeometry(0.05, 0.08, 2 * P.wz - 1.0)), carbon, x * (sideX(P, 0, 0.42) + 0.01), 0.36, 0);
  }
  if (model === 'hyper') for (const x of [-1, 1]) add(geo('intake2', () => new THREE.BoxGeometry(0.04, 0.16, 0.5)), carbon, x * (sideX(P, -0.55, 0.6) + 0.005), 0.6, -0.55);
  return out;
}

function addCarMods(g, t, hasWing = false, P = bodyPreset('city')) {
  const carbon = new THREE.MeshStandardMaterial({ color: '#1b1b22', roughness: 0.35, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d9dee5', roughness: 0.15, metalness: 1 });
  const add = (geometry, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  if ((t.speed || 0) >= 2 && !hasWing) {
    const big = t.speed >= 5, z = P.zR + 0.3;
    for (const x of [-0.55, 0.55]) add(geo('wingPost2', () => new THREE.BoxGeometry(0.05, 0.26, 0.1)), carbon, x, bodyTopY(P, z) + 0.1, z);
    add(geo(big ? 'wingBig' : 'wing', () => new RoundedBoxGeometry(big ? 1.95 : 1.7, 0.06, big ? 0.5 : 0.38, 2, 0.02)), carbon, 0, bodyTopY(P, z) + 0.24, z - 0.04, -0.12);
  }
  if ((t.accel || 0) >= 2) {
    const pipe = geo('exhaust', () => { const c = new THREE.CylinderGeometry(0.075, 0.075, 0.22, 12); c.rotateX(Math.PI / 2); return c; });
    for (const x of t.accel >= 4 ? [-0.45, -0.3, 0.3, 0.45] : [-0.38, 0.38]) add(pipe, chrome, x, 0.33, P.zR - 0.04);
  }
  if ((t.accel || 0) >= 4) add(geo('scoop2', () => new RoundedBoxGeometry(0.5, 0.11, 0.56, 2, 0.04)), carbon, 0, bodyTopY(P, 1.4) + 0.07, 1.4, slopeAt(P, 1.4));
  if ((t.brake || 0) >= 3) add(geo('splitter2', () => new THREE.BoxGeometry(1.75, 0.04, 0.26)), carbon, 0, 0.32, P.zF - 0.02);
  if ((t.drift || 0) >= 2) {
    const glowMat = new THREE.MeshBasicMaterial({ color: t.drift >= 5 ? '#ff3df0' : '#2ee6ff', map: underglowTexture(), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    glowMat.color.multiplyScalar(1.6);
    const neon = new THREE.Mesh(geo('underglow', () => { const p = new THREE.PlaneGeometry(3.4, 6.0); p.rotateX(-Math.PI / 2); return p; }), glowMat);
    neon.position.y = 0.2;
    g.add(neon);
  }
}

export function makeTree(scale = 1, color = '#52b788') {
  const g = new THREE.Group();
  mesh(g, geo('trunk', () => new THREE.CylinderGeometry(0.18, 0.26, 1.8, 7)), '#7f5539', 0, 0.9, 0);
  mesh(g, geo('crown', () => new THREE.IcosahedronGeometry(1.4, 0)), color, 0, 2.6, 0);
  mesh(g, geo('crown2', () => new THREE.IcosahedronGeometry(0.95, 0)), color, 0.5, 3.4, 0.2);
  const out = compactGroup(g);
  out.scale.setScalar(scale);
  return out;
}

export function makePine(scale = 1, color = '#2d6a4f') {
  const g = new THREE.Group();
  mesh(g, geo('pineTrunk', () => new THREE.CylinderGeometry(0.16, 0.24, 1.6, 6)), '#5e3b22', 0, 0.8, 0);
  mesh(g, geo('pine1', () => new THREE.ConeGeometry(1.5, 2.4, 7)), color, 0, 2.3, 0);
  mesh(g, geo('pine2', () => new THREE.ConeGeometry(1.1, 2.0, 7)), color, 0, 3.4, 0);
  mesh(g, geo('pine3', () => new THREE.ConeGeometry(0.7, 1.5, 7)), color, 0, 4.3, 0);
  const out = compactGroup(g);
  out.scale.setScalar(scale);
  return out;
}

export function makeLamp() {
  const g = new THREE.Group();
  mesh(g, geo('lampPole', () => new THREE.CylinderGeometry(0.07, 0.1, 4.2, 6)), '#3d405b', 0, 2.1, 0);
  mesh(g, geo('lampArm', () => new THREE.BoxGeometry(0.08, 0.08, 0.9)), '#3d405b', 0, 4.15, 0.4);
  mesh(g, geo('lampHead', () => new THREE.BoxGeometry(0.35, 0.16, 0.5)), '#3d405b', 0, 4.1, 0.85);
  const bulb = mesh(g, geo('lampBulb', () => new THREE.BoxGeometry(0.28, 0.05, 0.4)), glow('#fff3b0', 0.4), 0, 4.0, 0.85, null, false);
  const out = compactGroup(g, { keep: [bulb] });
  out.userData.bulb = bulb;
  return out;
}

export function makeBench() {
  const g = new THREE.Group();
  mesh(g, geo('benchSeat', () => new THREE.BoxGeometry(1.8, 0.1, 0.5)), '#bc6c25', 0, 0.5, 0);
  mesh(g, geo('benchBack', () => new THREE.BoxGeometry(1.8, 0.45, 0.08)), '#bc6c25', 0, 0.85, -0.24);
  for (const x of [-0.75, 0.75]) mesh(g, geo('benchLeg', () => new THREE.BoxGeometry(0.08, 0.5, 0.45)), '#3d405b', x, 0.25, 0);
  return compactGroup(g);
}

export function makeFountain() {
  const g = new THREE.Group();
  mesh(g, geo('fBasin', () => new THREE.CylinderGeometry(4, 4.3, 0.9, 24)), '#d6ccc2', 0, 0.45, 0);
  mesh(g, geo('fWater', () => new THREE.CylinderGeometry(3.6, 3.6, 0.1, 24)), toon('#48cae4', { emissive: '#0077b6', emissiveIntensity: 0.25 }), 0, 0.85, 0, null, false);
  mesh(g, geo('fPillar', () => new THREE.CylinderGeometry(0.4, 0.6, 2.4, 10)), '#d6ccc2', 0, 1.6, 0);
  mesh(g, geo('fBowl', () => new THREE.CylinderGeometry(1.3, 0.6, 0.4, 16)), '#d6ccc2', 0, 2.8, 0);
  mesh(g, geo('fTop', () => new THREE.SphereGeometry(0.35, 10, 8)), '#ffd23f', 0, 3.3, 0);
  return compactGroup(g);
}

export function makeCrate(size = 1, color = '#bc8a5f') {
  const g = new THREE.Group();
  mesh(g, geo(`crate${size}`, () => new RoundedBoxGeometry(size, size, size, 1, 0.05)), color, 0, size / 2, 0);
  return g;
}

/** A floating light beam that marks a place on the map (own business, drop-off point). */
export function makeBeacon(color = '#ffd23f', height = 60) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo(`beacon${height}`, () => new THREE.CylinderGeometry(0.6, 0.6, height, 12, 1, true)),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide }));
  m.position.y = height / 2;
  g.add(m);
  g.userData.beam = m;
  const ring = new THREE.Mesh(geo('beaconRing', () => new THREE.TorusGeometry(1.4, 0.12, 6, 24)), basic(color));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.3;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}

export { mesh, geo };
