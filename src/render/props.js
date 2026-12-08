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

/** The van that drives the players from the lobby to the city. +z is the front. */
export function makeVan() {
  const g = new THREE.Group();
  g.name = 'van';
  const body = '#2b2d42';
  mesh(g, geo('vanBody', () => new RoundedBoxGeometry(2.2, 2.05, 5.6, 3, 0.22)), body, 0, 1.55, 0);
  mesh(g, geo('vanNose', () => new RoundedBoxGeometry(2.16, 1.0, 1.1, 3, 0.2)), body, 0, 1.0, 2.95);
  mesh(g, geo('vanStripe', () => new THREE.BoxGeometry(2.24, 0.22, 5.0)), '#ffd23f', 0, 1.35, -0.2, null, false);
  mesh(g, geo('vanWind', () => new THREE.BoxGeometry(1.9, 0.75, 0.06)), toon('#1a2a3a', { emissive: '#0a1622', emissiveIntensity: 0.3 }), 0, 2.1, 2.78, [-0.2, 0, 0], false);
  for (const side of [-1, 1]) {
    mesh(g, geo('vanSideWin', () => new THREE.BoxGeometry(0.06, 0.6, 1.1)), '#1a2a3a', 1.11 * side, 2.1, 1.9, null, false);
    mesh(g, geo('vanMirror', () => new THREE.BoxGeometry(0.25, 0.2, 0.1)), '#111', 1.2 * side, 1.9, 2.5);
    mesh(g, geo('vanLight', () => new THREE.BoxGeometry(0.4, 0.22, 0.06)), glow('#fff3b0', 1.2), 0.7 * side, 1.15, 3.51, null, false);
    mesh(g, geo('vanTail', () => new THREE.BoxGeometry(0.3, 0.35, 0.06)), glow('#d00000', 0.8), 0.85 * side, 1.3, -2.81, null, false);
    // decal: logo on both sides
    const tex = textTexture(['M.A.B.', 'TRANSPORTS'], { w: 512, h: 256, bg: null, fg: '#ffd23f', size: 70 });
    const decal = new THREE.Mesh(geo('vanDecal', () => new THREE.PlaneGeometry(2.4, 1.2)), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    decal.position.set(1.115 * side, 1.95, -0.6);
    decal.rotation.y = (Math.PI / 2) * side;
    g.add(decal);
  }
  mesh(g, geo('vanBumper', () => new THREE.BoxGeometry(2.2, 0.25, 0.25)), '#9aa0a6', 0, 0.55, 3.45);
  mesh(g, geo('vanBumperB', () => new THREE.BoxGeometry(2.2, 0.25, 0.25)), '#9aa0a6', 0, 0.55, -2.85);
  const door = mesh(g, geo('vanDoor', () => new THREE.BoxGeometry(0.08, 1.75, 1.7)), toon('#34374f'), -1.13, 1.45, 0.6);
  mesh(door, geo('vanHandle', () => new THREE.BoxGeometry(0.06, 0.06, 0.3)), '#c9ced6', -0.06, 0.1, 0.5, null, false);
  const wl = wheels(g, [-1.02, 1.02], [-1.8, 2.3]);
  const out = compactGroup(g, { keep: [door, ...wl] });
  out.name = 'van';
  out.userData.wheels = wl;
  out.userData.door = door;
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
  const ring = new THREE.Mesh(geo('beaconRing', () => new THREE.TorusGeometry(1.4, 0.12, 6, 24)), basic(color));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.3;
  g.add(ring);
  g.userData.ring = ring;
  return g;
}

export { mesh, geo };
