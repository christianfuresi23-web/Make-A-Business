// Reusable scenery: van, cars, trees, lamps, benches, fountain...
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toon, glow, textTexture, basic } from './materials.js';
import { compactGroup } from './batch.js';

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

const CAR_COLORS = ['#e63946', '#f1faee', '#457b9d', '#ffb703', '#2a9d8f', '#8338ec', '#fb8500', '#adb5bd', '#264653', '#ff70a6'];

export function makeCar(color = null, police = false) {
  const g = new THREE.Group();
  const c = police ? '#f8f9fa' : color || CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
  mesh(g, geo('carBody', () => new RoundedBoxGeometry(1.9, 0.75, 4.2, 3, 0.25)), c, 0, 0.75, 0);
  mesh(g, geo('carCabin', () => new RoundedBoxGeometry(1.65, 0.7, 2.2, 3, 0.25)), c, 0, 1.38, -0.25);
  mesh(g, geo('carGlass', () => new THREE.BoxGeometry(1.68, 0.48, 2.0)), '#22313f', 0, 1.42, -0.25, null, false);
  for (const side of [-1, 1]) {
    mesh(g, geo('carLight', () => new THREE.BoxGeometry(0.36, 0.16, 0.05)), glow('#fff3b0', 1.0), 0.6 * side, 0.85, 2.11, null, false);
    mesh(g, geo('carTail', () => new THREE.BoxGeometry(0.36, 0.16, 0.05)), glow('#d00000', 0.7), 0.6 * side, 0.85, -2.11, null, false);
  }
  if (police) {
    mesh(g, geo('copStripe', () => new THREE.BoxGeometry(1.94, 0.2, 3.6)), '#1d3557', 0, 0.82, 0, null, false);
    const bar = new THREE.Group(); bar.position.set(0, 1.8, -0.25); g.add(bar);
    g.userData.lightR = mesh(bar, geo('copR', () => new THREE.BoxGeometry(0.5, 0.16, 0.3)), glow('#ff2d2d', 1.5), -0.28, 0, 0, null, false);
    g.userData.lightB = mesh(bar, geo('copB', () => new THREE.BoxGeometry(0.5, 0.16, 0.3)), glow('#2d6bff', 1.5), 0.28, 0, 0, null, false);
  }
  wheels(g, [-0.92, 0.92], [-1.35, 1.35], 0.36, 0.36);
  return compactGroup(g, { keep: police ? [g.userData.lightR.parent] : [] });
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
