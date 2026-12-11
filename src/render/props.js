// Reusable scenery: van, cars, trees, lamps, benches, fountain...
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, glow, textTexture, basic } from './materials.js';
import { compactGroup } from './batch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
  const B = (w, h, d) => geo(`vb${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
  // chassis, floor, roof
  mesh(g, B(2.2, 0.36, 5.6), '#1f2033', 0, 0.36, 0);
  mesh(g, B(2.0, 0.07, 4.1), '#3d4152', 0, 0.565, -0.75, null, false);
  mesh(g, geo('vanRoof', () => new RoundedBoxGeometry(2.3, 0.2, 5.7, 2, 0.08)), body, 0, 2.6, 0);
  // walls: left (+x) full, right (-x) around the sliding door opening (z -0.3 .. 1.2), rear
  mesh(g, B(0.1, 1.95, 5.6), body, 1.05, 1.55, 0);
  mesh(g, B(0.1, 1.95, 2.5), body, -1.05, 1.55, -1.55);
  mesh(g, B(0.1, 1.95, 1.6), body, -1.05, 1.55, 2.0);
  mesh(g, B(0.1, 0.24, 1.5), body, -1.05, 2.45, 0.45);
  mesh(g, B(2.2, 1.95, 0.1), body, 0, 1.55, -2.75);
  mesh(g, B(0.03, 1.7, 0.03), '#15161f', 0, 1.5, -2.81, null, false);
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
  // cab: bonnet, windscreen, side windows, seats, wheel
  mesh(g, geo('vanNose', () => new RoundedBoxGeometry(2.16, 1.0, 1.1, 3, 0.2)), body, 0, 1.0, 2.95);
  mesh(g, geo('vanWind', () => new THREE.BoxGeometry(1.9, 0.75, 0.06)), toon('#1a2a3a', { emissive: '#0a1622', emissiveIntensity: 0.3 }), 0, 2.1, 2.78, [-0.2, 0, 0], false);
  for (const side of [-1, 1]) {
    mesh(g, geo('vanSideWin', () => new THREE.BoxGeometry(0.06, 0.6, 1.1)), '#1a2a3a', 1.11 * side, 2.1, 1.95, null, false);
    mesh(g, geo('vanMirror', () => new THREE.BoxGeometry(0.25, 0.2, 0.1)), '#111', 1.2 * side, 1.9, 2.5);
    mesh(g, geo('vanLight', () => new THREE.BoxGeometry(0.4, 0.22, 0.06)), glow('#fff3b0', 1.2), 0.7 * side, 1.15, 3.51, null, false);
    mesh(g, geo('vanTail', () => new THREE.BoxGeometry(0.3, 0.35, 0.06)), glow('#d00000', 0.8), 0.85 * side, 1.3, -2.81, null, false);
    mesh(g, B(0.6, 0.12, 0.6), '#30323d', 0.5 * side, 0.95, 1.95);
    mesh(g, B(0.6, 0.7, 0.12), '#30323d', 0.5 * side, 1.35, 1.65);
  }
  mesh(g, geo('vanWheelS', () => new THREE.TorusGeometry(0.2, 0.03, 6, 16)), '#111', 0.5, 1.55, 2.45, [-0.6, 0, 0], false);
  // yellow stripe and the M.A.B. logo on both sides
  mesh(g, B(0.02, 0.22, 5.0), stripe, 1.105, 1.35, -0.2, null, false);
  mesh(g, B(0.02, 0.22, 2.4), stripe, -1.105, 1.35, -1.55, null, false);
  mesh(g, B(0.02, 0.22, 1.4), stripe, -1.105, 1.35, 1.95, null, false);
  const tex = textTexture(['M.A.B.', 'TRANSPORTS'], { w: 512, h: 256, bg: null, fg: '#ffd23f', size: 70 });
  const decalMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
  const decalL = new THREE.Mesh(geo('vanDecal', () => new THREE.PlaneGeometry(2.4, 1.2)), decalMat);
  decalL.position.set(1.115, 1.95, -0.6); decalL.rotation.y = Math.PI / 2; g.add(decalL);
  const decalR = new THREE.Mesh(geo('vanDecalR', () => new THREE.PlaneGeometry(1.9, 0.95)), decalMat);
  decalR.position.set(-1.115, 2.0, -1.55); decalR.rotation.y = -Math.PI / 2; g.add(decalR);
  mesh(g, geo('vanBumper', () => new THREE.BoxGeometry(2.2, 0.25, 0.25)), '#9aa0a6', 0, 0.55, 3.45);
  mesh(g, geo('vanBumperB', () => new THREE.BoxGeometry(2.2, 0.25, 0.25)), '#9aa0a6', 0, 0.55, -2.85);
  // the sliding door (moves back along the outside of the van)
  const door = mesh(g, geo('vanDoor2', () => new THREE.BoxGeometry(0.08, 1.82, 1.56)), toon('#34374f'), -1.14, 1.46, 0.45);
  mesh(door, geo('vanHandle', () => new THREE.BoxGeometry(0.06, 0.06, 0.3)), '#c9ced6', -0.06, 0.1, 0.5, null, false);
  mesh(door, geo('vanDoorStripe', () => new THREE.BoxGeometry(0.02, 0.22, 1.56)), stripe, -0.05, -0.11, 0, null, false);
  mesh(door, geo('vanDoorWin', () => new THREE.BoxGeometry(0.02, 0.5, 0.9)), '#1a2a3a', -0.05, 0.55, 0.1, null, false);
  const wl = wheels(g, [-1.02, 1.02], [-1.8, 2.3]);
  const out = compactGroup(g, { keep: [door, ...wl] });
  out.name = 'van';
  out.userData.wheels = wl;
  out.userData.door = door;
  out.userData.doorZ = 0.45;
  return out;
}

const CAR_COLORS = ['#ff6a00', '#7b2ff7', '#00b4a6', '#e63946', '#ffd000', '#2f6bff', '#ff3d9a', '#f1f1f1', '#1b1b22', '#9bff3d'];

// ---- smooth sports car (shared geometries, cached materials)
function profileShape(pts) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p.length === 4) sh.quadraticCurveTo(p[0], p[1], p[2], p[3]); else sh.lineTo(p[0], p[1]);
  }
  sh.closePath();
  return sh;
}
/**
 * Extrudes a side profile (z forward, y up) across the car's width with soft rounded edges, then shapes it:
 * narrower nose and tail seen from above, sides leaning in towards the roof (no boxy slab sides).
 */
function extrudeSide(name, pts, width, bevel, { lean = 0.12, taper = 0.24, top = 0.55 } = {}) {
  return geo(name, () => {
    const g = new THREE.ExtrudeGeometry(profileShape(pts), { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 6, curveSegments: 18, steps: 1 });
    g.translate(0, 0, -(width - bevel * 2) / 2);
    g.rotateY(Math.PI / 2); // profile x -> world z (front), extrusion -> world x (width)
    const pos = g.attributes.position;
    const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const k = 1 - taper * sm(1.15, 2.35, Math.abs(z)) - lean * sm(top, top + 0.7, y);
      pos.setX(i, x * k);
    }
    g.computeVertexNormals();
    return g;
  });
}
const BODY_PTS = [
  [-2.16, 0.3], [-2.27, 0.48, -2.22, 0.66], [-2.05, 0.8], [-1.3, 0.86], [0.9, 0.84], [1.7, 0.78, 2.2, 0.58], [2.36, 0.42, 2.2, 0.3],
  [1.92, 0.3], [1.92, 0.9, 1.38, 0.9], [0.84, 0.9, 0.84, 0.3], [-0.84, 0.3], [-0.84, 0.9, -1.38, 0.9], [-1.92, 0.9, -1.92, 0.3],
];
const CABIN_PTS = [[-1.42, 0.82], [-0.82, 1.2, -0.22, 1.22], [0.32, 1.22], [0.78, 1.2, 1.2, 0.84], [-1.3, 0.8]];
const ROOF_PTS = [[-0.98, 1.1], [-0.55, 1.255, -0.15, 1.262], [0.25, 1.262], [0.5, 1.25, 0.66, 1.15], [0.52, 1.12], [-0.9, 1.06]];

const carMats = new Map();
function paintMat(color, irid = false) {
  const k = `${color}|${irid}`;
  let m = carMats.get(k);
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.45, roughness: 0.26, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });
    if (irid) { m.iridescence = 1; m.iridescenceIOR = 1.6; m.iridescenceThicknessMinimum = 200; m.iridescenceThicknessMaximum = 900; }
    carMats.set(k, m);
  }
  return m;
}
const CAR_GLASS = new THREE.MeshPhysicalMaterial({ color: '#0b1622', metalness: 0.3, roughness: 0.04, clearcoat: 1, envMapIntensity: 1.4 });
const CAR_DARK = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.55, metalness: 0.2 });
const CAR_TYRE = new THREE.MeshStandardMaterial({ color: '#111114', roughness: 0.85 });
const CAR_RIM = new THREE.MeshStandardMaterial({ color: '#c9ced6', metalness: 0.95, roughness: 0.22, envMapIntensity: 1.2 });
const CAR_LED = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8f6ff').multiplyScalar(1.6), toneMapped: false });
const CAR_TAIL = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff1e3c').multiplyScalar(1.4), toneMapped: false });

// slot name -> material for a car; 'paint' and 'paint2' (roof on police cars) depend on the car
const SLOT_MAT = { glass: CAR_GLASS, dark: CAR_DARK, tyre: CAR_TYRE, rim: CAR_RIM, led: CAR_LED, tail: CAR_TAIL };

/** Builds the pieces of a car tagged by slot, then merges each slot into one geometry (cached per variant). */
function carSlots(variant, wheelsIn) {
  const key = `${variant}|${wheelsIn}`;
  if (geo.cache?.[key]) return geo.cache[key];
  const parts = {};
  const put = (slot, geometry, x = 0, y = 0, z = 0, rot = null) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0])));
    m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(m);
    (parts[slot] ||= []).push(g);
  };
  put('paint', extrudeSide('carBody3', BODY_PTS, 1.96, 0.12, { lean: 0.14, taper: 0.26, top: 0.5 }));
  put('glass', extrudeSide('carCabin3', CABIN_PTS, 1.6, 0.06, { lean: 0.26, taper: 0.1, top: 0.85 }));
  put(variant === 'police' ? 'paint2' : 'paint', extrudeSide('carRoof3', ROOF_PTS, 1.4, 0.05, { lean: 0.05, taper: 0.05, top: 1.1 }));
  put('dark', geo('carUnder', () => new THREE.BoxGeometry(1.6, 0.16, 3.7)), 0, 0.26, 0);
  put('dark', geo('carGrille2', () => new RoundedBoxGeometry(1.1, 0.12, 0.12, 2, 0.05)), 0, 0.4, 2.25);
  put('dark', geo('carSplitter', () => new RoundedBoxGeometry(1.5, 0.05, 0.3, 2, 0.02)), 0, 0.28, 2.2);
  for (const side of [-1, 1]) {
    put('led', geo('carHL2', () => new RoundedBoxGeometry(0.46, 0.05, 0.1, 2, 0.02)), 0.58 * side, 0.64, 2.14, [0, -0.32 * side, 0.12 * side]);
    put('dark', geo('carVent', () => new RoundedBoxGeometry(0.06, 0.14, 0.5, 2, 0.02)), 0.86 * side, 0.55, 0.45);
    put('paint', geo('carMirror', () => new RoundedBoxGeometry(0.2, 0.12, 0.16, 2, 0.05)), 0.86 * side, 0.98, 0.7);
  }
  put('tail', geo('carTailBar2', () => new RoundedBoxGeometry(1.4, 0.05, 0.08, 2, 0.02)), 0, 0.72, -2.18);
  put('dark', geo('carDiffuser', () => new RoundedBoxGeometry(1.3, 0.12, 0.2, 2, 0.04)), 0, 0.3, -2.12);
  if (variant === 'police') put('paint2', geo('copStripe3', () => new THREE.BoxGeometry(1.92, 0.14, 2.4)), 0, 0.6, -0.1);
  if (variant === 'taxi') for (let k = 0; k < 6; k++) for (const side of [-1, 1]) put('dark', geo('taxiCheck', () => new THREE.BoxGeometry(0.02, 0.1, 0.22)), 0.9 * side, 0.6, -1.3 + k * 0.45);
  if (wheelsIn) for (const x of [-0.84, 0.84]) for (const z of [-1.38, 1.38]) wheelParts(put, x, 0.38, z);
  const out = {};
  for (const [slot, list] of Object.entries(parts)) { out[slot] = mergeGeometries(list); out[slot].computeBoundingSphere(); for (const g of list) g.dispose(); }
  (geo.cache ||= {})[key] = out;
  return out;
}

function wheelParts(put, x, y, z) {
  put('tyre', geo('carTyre2', () => { const g = new THREE.TorusGeometry(0.27, 0.12, 14, 28); g.rotateY(Math.PI / 2); return g; }), x, y, z);
  put('rim', geo('carRim2', () => { const g = new THREE.CylinderGeometry(0.25, 0.25, 0.18, 24); g.rotateZ(Math.PI / 2); return g; }), x, y, z);
  put('dark', geo('carHub', () => { const g = new THREE.CylinderGeometry(0.09, 0.09, 0.2, 12); g.rotateZ(Math.PI / 2); return g; }), x, y, z);
  for (let k = 0; k < 6; k++) put('dark', geo('carSpoke2', () => new THREE.BoxGeometry(0.04, 0.21, 0.03)), x + 0.095 * Math.sign(x || 1), y, z, [(k / 6) * Math.PI * 2, 0, 0]);
}

function wheelGroup() {
  geo.cache ||= {};
  if (!geo.cache.wheelOnly) {
    const parts = {};
    const put = (slot, geometry, x = 0, y = 0, z = 0, rot = null) => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))), new THREE.Vector3(1, 1, 1));
      let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
      for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
      g.applyMatrix4(m);
      (parts[slot] ||= []).push(g);
    };
    wheelParts(put, 0, 0, 0);
    geo.cache.wheelOnly = Object.fromEntries(Object.entries(parts).map(([k, l]) => [k, mergeGeometries(l)]));
  }
  const w = new THREE.Group();
  for (const [slot, g] of Object.entries(geo.cache.wheelOnly)) { const m = new THREE.Mesh(g, SLOT_MAT[slot]); m.castShadow = true; w.add(m); }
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
  const slots = carSlots(variant, !dynamic);
  const g = new THREE.Group();
  const c = opts.police ? '#f4f6fb' : opts.taxi ? '#ffcc00' : color || CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
  const irid = opts.iridescent ?? (!opts.police && !opts.taxi && Math.random() < 0.18);
  const paint = paintMat(c, irid);
  for (const [slot, gg] of Object.entries(slots)) {
    const mat = slot === 'paint' ? paint : slot === 'paint2' ? paintMat('#1d3557') : SLOT_MAT[slot];
    const m = new THREE.Mesh(gg, mat);
    m.castShadow = slot !== 'led' && slot !== 'tail';
    m.receiveShadow = true;
    g.add(m);
  }
  if (opts.police) {
    const bar = new THREE.Group(); bar.position.set(0, 1.34, -0.1); g.add(bar);
    const lr = new THREE.Mesh(geo('copR2', () => new RoundedBoxGeometry(0.5, 0.14, 0.28, 2, 0.05)), glow('#ff2d2d', 1.6).clone());
    const lb = new THREE.Mesh(geo('copB2', () => new RoundedBoxGeometry(0.5, 0.14, 0.28, 2, 0.05)), glow('#2d6bff', 1.6).clone());
    lr.position.x = -0.28; lb.position.x = 0.28;
    bar.add(lr, lb);
    g.userData.lightR = lr; g.userData.lightB = lb;
  }
  if (opts.taxi) {
    const tex = textTexture(['TAXI'], { w: 256, h: 96, bg: '#1b1530', fg: '#ffcc00', border: '#ffcc00', radius: 20 });
    const sign = new THREE.Mesh(geo('taxiSign', () => new RoundedBoxGeometry(0.7, 0.24, 0.3, 2, 0.06)), new THREE.MeshBasicMaterial({ map: tex }));
    sign.position.set(0, 1.4, -0.05);
    g.add(sign);
  }
  const kit = opts.model && !opts.police && !opts.taxi ? addModelKit(g, opts.model) : {};
  if (opts.tune) addCarMods(g, opts.tune, kit.wing);
  const wheels = [];
  if (dynamic) {
    for (const x of [-0.84, 0.84]) for (const z of [-1.38, 1.38]) {
      const w = wheelGroup();
      w.position.set(x, 0.38, z);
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
  const shape = MODEL_SHAPE[opts.model];
  if (shape && !opts.police && !opts.taxi) g.scale.set(...shape);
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
// width, height, length of each model compared with the city car
const MODEL_SHAPE = { coupe: [1.0, 0.95, 0.92], muscle: [1.06, 1.0, 1.08], sport: [1.04, 0.9, 1.0], gt: [1.06, 0.88, 1.1], hyper: [1.12, 0.8, 1.08] };

/** Parts that come with a model: stripes and scoop (muscle), wings, ducktail, side skirts and intakes. */
function addModelKit(g, model) {
  const carbon = new THREE.MeshStandardMaterial({ color: '#1b1b22', roughness: 0.35, metalness: 0.4 });
  const white = new THREE.MeshStandardMaterial({ color: '#f8f9fa', roughness: 0.3 });
  const add = (geometry, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  const out = { wing: false };
  if (model === 'coupe') add(geo('lip', () => new THREE.BoxGeometry(1.5, 0.05, 0.2)), carbon, 0, 0.9, -1.98, 0.15);
  if (model === 'muscle') {
    for (const x of [-0.18, 0.18]) {
      add(geo('stripeHood', () => new THREE.BoxGeometry(0.14, 0.02, 1.3)), white, x, 0.87, 1.45, 0.06);
      add(geo('stripeRoof', () => new THREE.BoxGeometry(0.14, 0.02, 1.1)), white, x, 1.275, -0.2);
      add(geo('stripeTrunk', () => new THREE.BoxGeometry(0.14, 0.02, 0.7)), white, x, 0.87, -1.6);
    }
    add(geo('scoopBig', () => new RoundedBoxGeometry(0.6, 0.18, 0.7, 2, 0.05)), carbon, 0, 0.93, 1.1);
  }
  if (model === 'sport' || model === 'hyper') {
    const big = model === 'hyper';
    for (const x of [-0.6, 0.6]) add(geo('kitPost', () => new THREE.BoxGeometry(0.06, 0.36, 0.14)), carbon, x, 1.0, -1.86);
    add(geo(big ? 'kitWingBig' : 'kitWing', () => new RoundedBoxGeometry(big ? 2.0 : 1.75, 0.06, big ? 0.55 : 0.4, 2, 0.02)), carbon, 0, 1.2, -1.94, -0.12);
    out.wing = true;
  }
  if (model === 'gt') add(geo('ducktail', () => new THREE.BoxGeometry(1.6, 0.08, 0.3)), carbon, 0, 0.92, -2.0, 0.35);
  if (model === 'gt' || model === 'hyper') {
    for (const x of [-0.93, 0.93]) add(geo('skirt', () => new THREE.BoxGeometry(0.06, 0.12, 2.2)), carbon, x, 0.32, 0);
  }
  if (model === 'hyper') for (const x of [-0.92, 0.92]) add(geo('intake', () => new THREE.BoxGeometry(0.05, 0.22, 0.6)), carbon, x, 0.62, -0.95);
  return out;
}

function addCarMods(g, t, hasWing = false) {
  const carbon = new THREE.MeshStandardMaterial({ color: '#1b1b22', roughness: 0.35, metalness: 0.4 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d9dee5', roughness: 0.15, metalness: 1 });
  const add = (geometry, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geometry, mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; g.add(m); return m; };
  if ((t.speed || 0) >= 2 && !hasWing) {
    const big = t.speed >= 5;
    for (const x of [-0.55, 0.55]) add(geo('wingPost', () => new THREE.BoxGeometry(0.06, 0.3, 0.12)), carbon, x, 0.98, -1.86);
    add(geo(big ? 'wingBig' : 'wing', () => new RoundedBoxGeometry(big ? 1.95 : 1.7, 0.06, big ? 0.5 : 0.38, 2, 0.02)), carbon, 0, 1.15, -1.92, -0.12);
  }
  if ((t.accel || 0) >= 2) {
    const pipe = geo('exhaust', () => { const c = new THREE.CylinderGeometry(0.075, 0.075, 0.22, 12); c.rotateX(Math.PI / 2); return c; });
    for (const x of t.accel >= 4 ? [-0.45, -0.3, 0.3, 0.45] : [-0.38, 0.38]) add(pipe, chrome, x, 0.33, -2.2);
  }
  if ((t.accel || 0) >= 4) add(geo('scoop', () => new RoundedBoxGeometry(0.56, 0.14, 0.62, 2, 0.04)), carbon, 0, 0.9, 1.05);
  if ((t.brake || 0) >= 3) add(geo('splitter', () => new THREE.BoxGeometry(1.85, 0.05, 0.32)), carbon, 0, 0.26, 2.28);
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
