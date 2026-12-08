// Night forest for the bankruptcy cutscene: the van parks on a dirt road, the driver walks you into the trees.
import * as THREE from 'three';
import { toon, glow, VERTEX_TOON } from './materials.js';
import { makeVan } from './props.js';
import { Batcher, Instancer } from './batch.js';
import { Rng } from '../util.js';

export const FOREST_ORIGIN = new THREE.Vector3(0, 0, 4000);

export class ForestView {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'forest';
    this.root.position.copy(FOREST_ORIGIN);
    const r = new Rng(99);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), toon('#1f3b2b'));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.root.add(ground);
    const b = new Batcher();
    // dirt road and a path into the woods
    b.box(0, 0.01, -20, 7, 0.02, 120, '#5c4a37');
    for (let k = 0; k < 16; k++) b.box(-4 - k * 1.3 + r.float(-0.3, 0.3), 0.015, 4 + k * 0.6, 2.4, 0.02, 2.2, '#4d3d2d', r.float(-0.4, 0.4));
    // rocks and bushes
    for (let k = 0; k < 60; k++) {
      const x = r.float(-60, 60), z = r.float(-60, 60);
      if (Math.abs(x) < 6 || (x < 0 && x > -26 && z > 0 && z < 16)) continue;
      if (r.chance(0.5)) b.box(x, 0.3, z, r.float(0.6, 1.6), r.float(0.5, 1.1), r.float(0.6, 1.4), '#4a4e5a', r.float(0, 3));
      else b.box(x, 0.45, z, r.float(1.2, 2.2), 0.9, r.float(1.2, 2.2), '#244a33', r.float(0, 3));
    }
    this.root.add(b.build(VERTEX_TOON));
    // pines
    const pt = new Instancer(new THREE.CylinderGeometry(0.2, 0.3, 1.8, 6).translate(0, 0.9, 0), toon('#3d2a1c'));
    const p1 = new Instancer(new THREE.ConeGeometry(1.7, 2.8, 7).translate(0, 2.6, 0), toon('#ffffff'), { colors: true });
    const p2 = new Instancer(new THREE.ConeGeometry(1.25, 2.3, 7).translate(0, 3.9, 0), toon('#ffffff'), { colors: true });
    const p3 = new Instancer(new THREE.ConeGeometry(0.8, 1.7, 7).translate(0, 5.0, 0), toon('#ffffff'), { colors: true });
    const cols = ['#173d2a', '#1e4d35', '#123123', '#24543c'];
    for (let k = 0; k < 520; k++) {
      const x = r.float(-110, 110), z = r.float(-110, 110);
      if (Math.abs(x) < 5.5) continue;
      if (x < 0 && x > -30 && z > -1 && z < 17 && Math.abs(z - (4 + (-x - 4) * 0.46)) < 4) continue;
      if (x > -14 && x < 6 && z > -6 && z < 22) continue;
      const s = r.float(1.1, 2.4), c = r.pick(cols), ry = r.float(0, 6);
      pt.add(x, 0, z, ry, s); p1.add(x, 0, z, ry, s, s, s, c); p2.add(x, 0, z, ry, s, s, s, c); p3.add(x, 0, z, ry, s, s, s, c);
    }
    this.root.add(pt.build(), p1.build(), p2.build(), p3.build());
    // the moon
    const moon = new THREE.Mesh(new THREE.SphereGeometry(14, 20, 14), new THREE.MeshBasicMaterial({ color: '#f1f0d8', fog: false }));
    moon.position.set(-160, 140, -320);
    this.root.add(moon);
    // the van, parked with headlights on
    this.van = makeVan();
    this.van.position.set(1.5, 0, -6);
    this.van.rotation.y = 0;
    this.root.add(this.van);
    const beamMat = new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.12, depthWrite: false });
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 14, 16, 1, true).translate(0, -7, 0), beamMat);
      beam.rotation.x = -Math.PI / 2 + 0.08;
      beam.position.set(1.5 + side * 0.7, 1.15, -2.4);
      this.root.add(beam);
    }
    // fireflies
    this.flies = [];
    for (let k = 0; k < 24; k++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), glow('#d8f3a0', 2));
      f.position.set(r.float(-25, 10), r.float(0.6, 2.6), r.float(-8, 22));
      f.userData.phase = r.float(0, 6);
      this.root.add(f);
      this.flies.push(f);
    }
    this.time = 0;
  }

  /** World position of a point given in forest-local coordinates. */
  world(x, y, z) { return new THREE.Vector3(x, y, z).add(FOREST_ORIGIN); }

  update(dt) {
    this.time += dt;
    for (const f of this.flies) {
      const p = f.userData.phase;
      f.position.y += Math.sin(this.time * 1.7 + p) * dt * 0.3;
      f.position.x += Math.cos(this.time * 0.8 + p) * dt * 0.4;
      f.visible = Math.sin(this.time * 3 + p * 3) > -0.3;
    }
  }
}
