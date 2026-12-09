// Inside the police station: a row of cells with bars, bunks and a guard at his desk.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { JAIL } from '../sim/jaillayout.js';
import { Batcher } from './batch.js';
import { toon, glow, textTexture, VERTEX_TOON } from './materials.js';
import { Character, npcAppearance, ANIM } from './character.js';

export class JailView {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'jail';
    this.root.visible = false;
    const W = (JAIL.cells * JAIL.cellW) / 2, D = JAIL.cellD, H = JAIL.wallH, C = JAIL.corridor;
    const b = new Batcher();
    // floor, walls, ceiling
    b.aabb(-W - 0.4, -0.1, -D - 0.4, W + 0.4, 0, C + 0.4, '#8d8f94');
    for (let x = -W; x < W; x += 1.2) b.aabb(x, 0.001, -D, x + 0.02, 0.006, C, '#7b7d82');
    b.aabb(-W - 0.4, 0, -D - 0.4, W + 0.4, H, -D, '#c9c2b4');
    b.aabb(-W - 0.4, 0, -D, -W, H, C, '#c9c2b4');
    b.aabb(W, 0, -D, W + 0.4, H, C, '#c9c2b4');
    b.aabb(-W - 0.4, 0, C, W + 0.4, H, C + 0.4, '#b7ae9e');
    b.aabb(-W - 0.4, H, -D - 0.4, W + 0.4, H + 0.2, C + 0.4, '#9a958c');
    // painted stripe and skirting
    b.aabb(-W, 1.1, -D - 0.001, W, 1.25, -D + 0.02, '#3d5a80');
    b.aabb(-W, 0, C - 0.02, W, 0.25, C, '#5c5f66');
    // walls between the cells
    for (let k = 0; k <= JAIL.cells; k++) {
      const x = -W + k * JAIL.cellW;
      b.aabb(x - 0.1, 0, -D, x + 0.1, H, 0, '#c9c2b4');
    }
    // each cell: bunk, blanket, pillow, toilet, sink, small barred window
    for (let k = 0; k < JAIL.cells; k++) {
      const cx = -W + (k + 0.5) * JAIL.cellW;
      b.aabb(cx - 1.75, 0, -D + 0.1, cx - 0.55, 0.45, -D + 2.2, '#6c757d');
      b.aabb(cx - 1.7, 0.45, -D + 0.15, cx - 0.6, 0.6, -D + 2.15, ['#3a5a40', '#7b2d26', '#1d3557', '#6d597a'][k % 4]);
      b.aabb(cx - 1.6, 0.6, -D + 0.2, cx - 0.7, 0.75, -D + 0.6, '#f1f3f5');
      b.aabb(cx + 1.05, 0, -D + 0.2, cx + 1.6, 0.45, -D + 0.75, '#e9ecef');
      b.aabb(cx + 1.1, 0.45, -D + 0.15, cx + 1.55, 0.85, -D + 0.3, '#dee2e6');
      b.aabb(cx + 0.2, 0.85, -D + 0.05, cx + 0.8, 1.0, -D + 0.45, '#dee2e6');
      b.aabb(cx - 0.5, 2.5, -D - 0.01, cx + 0.5, 3.1, -D + 0.02, '#a8dadc');
    }
    // corridor: guard desk, bench, notice board
    b.aabb(W - 3.6, 0, C - 1.3, W - 1.2, 0.9, C - 0.5, '#7f5539');
    b.aabb(W - 3.7, 0.9, C - 1.4, W - 1.1, 0.98, C - 0.4, '#5e3b22');
    b.aabb(-W + 0.6, 0, C - 0.8, -W + 3.4, 0.45, C - 0.3, '#5e3b22');
    b.aabb(-1.5, 1.4, C - 0.03, 1.5, 2.6, C, '#d4a373');
    this.root.add(b.build(VERTEX_TOON));
    // the bars (one instanced mesh)
    const barGeo = new THREE.CylinderGeometry(0.035, 0.035, H, 8);
    const bars = [];
    for (let x = -W + 0.15; x < W; x += 0.22) {
      if (Math.abs(((x + W) % JAIL.cellW)) < 0.12) continue;
      bars.push(x);
    }
    const inst = new THREE.InstancedMesh(barGeo, toon('#4a4e5a'), bars.length + 1);
    const m4 = new THREE.Matrix4();
    bars.forEach((x, i) => { m4.makeTranslation(x, H / 2, 0); inst.setMatrixAt(i, m4); });
    inst.count = bars.length;
    inst.castShadow = true;
    this.root.add(inst);
    for (const y of [0.15, 1.6, H - 0.15]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.08, 0.1), toon('#4a4e5a'));
      rail.position.set(0, y, 0);
      this.root.add(rail);
    }
    // lights
    for (let k = 0; k < JAIL.cells; k++) {
      const cx = -W + (k + 0.5) * JAIL.cellW;
      const lamp = new THREE.Mesh(new RoundedBoxGeometry(1.2, 0.08, 0.35, 2, 0.03), glow('#f8fbff', 1.2));
      lamp.position.set(cx, H - 0.06, -D / 2);
      this.root.add(lamp);
    }
    const l1 = new THREE.PointLight('#eaf2ff', 10, 14, 1.4); l1.position.set(-W / 2, H - 0.6, -D / 2); this.root.add(l1);
    const l2 = new THREE.PointLight('#eaf2ff', 10, 14, 1.4); l2.position.set(W / 2, H - 0.6, -D / 2); this.root.add(l2);
    const l3 = new THREE.PointLight('#ffe8c4', 7, 10, 1.5); l3.position.set(W - 2.4, H - 0.5, C - 1.2); this.root.add(l3);
    // sign and the guard
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.55), new THREE.MeshBasicMaterial({ map: textTexture(['CARCERE · JAIL'], { w: 512, h: 108, bg: '#1d3557', fg: '#ffffff', border: '#f1faee' }) }));
    sign.position.set(0, 3.05, C - 0.02);
    sign.rotation.y = Math.PI;
    this.root.add(sign);
    this.guard = new Character(npcAppearance(4242, 'police'), { kind: 'police', outline: true });
    this.guard.root.position.set(W - 2.4, 0, C - 1.9);
    this.guard.root.rotation.y = Math.PI;
    this.root.add(this.guard.root);
  }

  update(dt) { this.guard.update(dt, ANIM.idle); }
}
