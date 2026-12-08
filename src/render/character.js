// Original chunky cartoon characters built from primitives, fully customizable, with procedural animation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon, OUTLINE, basic, VERTEX_TOON } from './materials.js';
import { COSMETICS, DEFAULT_APPEARANCE } from '../config.js';
import { Rng, damp } from '../util.js';

export const ANIM = { idle: 0, walk: 1, run: 2, sit: 3, interact: 4, escorted: 5, air: 6, cheer: 7 };

const G = {};
const geo = (k, make) => G[k] || (G[k] = make());
const half = (r, ws = 16) => new THREE.SphereGeometry(r, ws, 10, 0, Math.PI * 2, 0, Math.PI / 2);

function starShape(r1 = 0.1, r2 = 0.045) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return s;
}

const darken = (hex, f = 0.75) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return `#${c.getHexString()}`;
};

export class Character {
  /**
   * @param {object} app appearance
   * @param {object} opts { outline, kind: 'player'|'npc'|'police'|'driver'|'boss', scale }
   */
  constructor(app = DEFAULT_APPEARANCE, opts = {}) {
    this.opts = { outline: false, kind: 'player', scale: 1, ...opts };
    this.root = new THREE.Group();
    this.root.name = 'character';
    this.t = Math.random() * 10;
    this.phase = 0;
    this.move = 0;
    this.blinkT = 2 + Math.random() * 3;
    this.anim = 0;
    this.lookYaw = 0;
    this.build(app);
  }

  part(parent, geometry, color, x = 0, y = 0, z = 0, opts = {}) {
    const mat = typeof color === 'string' || typeof color === 'number' ? toon(color, opts.mat || null) : color;
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(x, y, z);
    if (opts.rot) m.rotation.set(...opts.rot);
    if (opts.scale) m.scale.set(...opts.scale);
    m.castShadow = true;
    parent.add(m);
    if (this.opts.outline && opts.outline !== false) {
      const o = new THREE.Mesh(geometry, OUTLINE);
      o.scale.setScalar(opts.outlineScale || 1.07);
      m.add(o);
    }
    return m;
  }

  build(app) {
    const a = { ...DEFAULT_APPEARANCE, ...app };
    this.app = a;
    this.disposeOwn();
    this.cape = null;
    this._olv = undefined;
    while (this.root.children.length) this.root.remove(this.root.children[0]);
    const kind = this.opts.kind;
    const s = this.opts.scale * (kind === 'driver' ? 1.18 : 0.82);
    const body = new THREE.Group();
    body.scale.setScalar(s);
    this.root.add(body);
    this.body = body;

    const skin = a.skin, top = a.topColor, bottom = a.bottomColor, shoe = a.shoes, hairC = a.hairColor;
    const topStyle = a.top;

    // ---- legs
    this.hips = new THREE.Group(); this.hips.position.y = 0.86; body.add(this.hips);
    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.15 * side, 0, 0);
      this.hips.add(pivot);
      if (a.bottom === 'pants') {
        this.part(pivot, geo('leg', () => new THREE.CapsuleGeometry(0.125, 0.42, 4, 10)), bottom, 0, -0.36, 0);
      } else {
        this.part(pivot, geo('thigh', () => new THREE.CapsuleGeometry(0.135, 0.12, 4, 10)), bottom, 0, -0.15, 0);
        this.part(pivot, geo('shin', () => new THREE.CapsuleGeometry(0.11, 0.3, 4, 10)), skin, 0, -0.44, 0);
      }
      this.part(pivot, geo('shoe', () => new RoundedBoxGeometry(0.23, 0.15, 0.35, 2, 0.06)), shoe, 0, -0.74, 0.05);
      this.legs.push(pivot);
    }
    if (a.bottom === 'skirt') {
      this.part(this.hips, geo('skirt', () => new THREE.CylinderGeometry(0.3, 0.44, 0.4, 14, 1)), bottom, 0, -0.12, 0);
    }

    // ---- torso
    this.torso = new THREE.Group(); this.torso.position.y = 0.86; body.add(this.torso);
    const torsoColor = topStyle === 'tux' ? '#1d1d24' : top;
    this.part(this.torso, geo('torso', () => new RoundedBoxGeometry(0.62, 0.64, 0.4, 3, 0.14)), torsoColor, 0, 0.33, 0);
    const front = 0.205;
    if (topStyle === 'suit' || topStyle === 'tux' || topStyle === 'jacket') {
      this.part(this.torso, geo('shirt', () => new THREE.BoxGeometry(0.18, 0.5, 0.02)), '#f8f9fa', 0, 0.36, front, { outline: false });
      if (topStyle === 'suit') this.part(this.torso, geo('tie', () => new THREE.BoxGeometry(0.075, 0.36, 0.025)), '#9d0208', 0, 0.32, front + 0.012, { outline: false });
      if (topStyle === 'tux') {
        this.part(this.torso, geo('bow', () => new THREE.ConeGeometry(0.06, 0.12, 4)), '#111', -0.055, 0.58, front + 0.02, { rot: [0, 0, -Math.PI / 2], outline: false });
        this.part(this.torso, geo('bow', () => new THREE.ConeGeometry(0.06, 0.12, 4)), '#111', 0.055, 0.58, front + 0.02, { rot: [0, 0, Math.PI / 2], outline: false });
      }
    }
    if (topStyle === 'hoodie') {
      this.part(this.torso, geo('hood', () => new THREE.TorusGeometry(0.2, 0.08, 8, 16)), darken(top, 0.85), 0, 0.64, -0.12, { rot: [Math.PI / 2.4, 0, 0] });
      this.part(this.torso, geo('pocket', () => new THREE.BoxGeometry(0.34, 0.14, 0.02)), darken(top, 0.85), 0, 0.12, front, { outline: false });
    }
    if (topStyle === 'tank') {
      for (const side of [-1, 1]) this.part(this.torso, geo('strap', () => new THREE.BoxGeometry(0.07, 0.1, 0.42)), top, 0.18 * side, 0.66, 0, { outline: false });
    }

    // ---- arms
    this.arms = [];
    const fullSleeve = ['hoodie', 'jacket', 'suit', 'tux'].includes(topStyle);
    const sleeveColor = topStyle === 'tux' ? '#1d1d24' : top;
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.41 * side, 0.57, 0);
      this.torso.add(pivot);
      if (fullSleeve) this.part(pivot, geo('arm', () => new THREE.CapsuleGeometry(0.11, 0.34, 4, 10)), sleeveColor, 0, -0.26, 0);
      else {
        this.part(pivot, geo('arm', () => new THREE.CapsuleGeometry(0.11, 0.34, 4, 10)), skin, 0, -0.26, 0);
        if (topStyle === 'tshirt') this.part(pivot, geo('sleeve', () => new THREE.CapsuleGeometry(0.128, 0.1, 4, 10)), top, 0, -0.07, 0);
      }
      this.part(pivot, geo('hand', () => new THREE.SphereGeometry(0.105, 12, 10)), skin, 0, -0.56, 0);
      this.arms.push(pivot);
    }
    if (kind === 'boss') {
      // businessman briefcase
      this.part(this.arms[1], geo('case', () => new RoundedBoxGeometry(0.42, 0.3, 0.12, 2, 0.03)), '#6f4518', 0, -0.76, 0.02);
    }

    // ---- head
    this.headPivot = new THREE.Group(); this.headPivot.position.y = 0.66; this.torso.add(this.headPivot);
    const head = new THREE.Group(); head.position.y = 0.3; this.headPivot.add(head);
    this.head = head;
    this.part(head, geo('head', () => new RoundedBoxGeometry(0.66, 0.62, 0.6, 3, 0.22)), skin, 0, 0, 0);
    this.eyes = [];
    for (const side of [-1, 1]) {
      const e = this.part(head, geo('eye', () => new THREE.SphereGeometry(0.058, 10, 8)), basic('#1b1530'), 0.135 * side, 0.04, 0.29, { scale: [1, 1.35, 0.6], outline: false });
      this.part(e, geo('shine', () => new THREE.SphereGeometry(0.018, 6, 4)), basic('#ffffff'), 0.015, 0.02, 0.045, { outline: false });
      this.eyes.push(e);
      this.part(head, geo('brow', () => new THREE.BoxGeometry(0.13, 0.03, 0.02)), darken(hairC, 0.8), 0.135 * side, 0.165, 0.3, { rot: [0, 0, -0.08 * side], outline: false });
    }
    this.part(head, geo('nose', () => new THREE.SphereGeometry(0.05, 8, 6)), darken(skin, 0.9), 0, -0.03, 0.31, { outline: false });
    this.mouth = this.part(head, geo('mouth', () => new RoundedBoxGeometry(0.14, 0.04, 0.02, 1, 0.01)), '#7a1f2b', 0, -0.13, 0.3, { outline: false });

    const covered = ['cap', 'beanie', 'cowboy', 'tophat', 'chef'].includes(a.hat) || kind === 'police';
    this.hatLift = a.hair === 'afro' && (covered || a.hat === 'crown') ? 0.3 : 0;
    this.buildHair(head, a.hair, hairC, covered);
    this.buildHat(head, a.hat, top);
    this.buildGlasses(head, a.glasses);
    this.buildAcc(a.acc, hairC);

    if (kind === 'police') this.buildHat(head, 'police', '#1d3557');
    if (this.opts.compact !== false) this.compact();
  }

  /** Merges the static parts attached to each animated pivot into one vertex-coloured mesh (far fewer draw calls). */
  compact() {
    const keep = new Set([...this.eyes, this.cape].filter(Boolean));
    const groups = [];
    this.root.traverse((o) => { if (!o.isMesh) groups.push(o); });
    this.outlines = [];
    this.ownGeos = [];
    const m4 = new THREE.Matrix4();
    for (const g of groups) {
      const parts = g.children.filter((m) => {
        if (!m.isMesh || keep.has(m) || m.material === OUTLINE) return false;
        const mat = m.material;
        if (mat.transparent || mat.side === THREE.DoubleSide) return false;
        if (mat.emissive && mat.emissiveIntensity > 0 && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0) return false;
        return m.children.every((c) => c.material === OUTLINE);
      });
      if (parts.length < 2) continue;
      const colorGeos = [], outlineGeos = [];
      for (const m of parts) {
        m.updateMatrix();
        const base = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(base.attributes)) if (name !== 'position' && name !== 'normal') base.deleteAttribute(name);
        const og = base.clone();
        base.applyMatrix4(m.matrix);
        const n = base.attributes.position.count;
        const col = new Float32Array(n * 3);
        const c = m.material.color;
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        base.setAttribute('color', new THREE.BufferAttribute(col, 3));
        colorGeos.push(base);
        const ol = m.children.find((ch) => ch.material === OUTLINE);
        if (ol) {
          ol.updateMatrix();
          og.deleteAttribute('normal');
          og.applyMatrix4(m4.multiplyMatrices(m.matrix, ol.matrix));
          outlineGeos.push(og);
        } else og.dispose();
        g.remove(m);
      }
      const merged = new THREE.Mesh(mergeGeometries(colorGeos), VERTEX_TOON);
      merged.castShadow = true;
      g.add(merged);
      this.ownGeos.push(merged.geometry);
      for (const x of colorGeos) x.dispose();
      if (outlineGeos.length) {
        const om = new THREE.Mesh(mergeGeometries(outlineGeos), OUTLINE);
        g.add(om);
        this.outlines.push(om);
        this.ownGeos.push(om.geometry);
        for (const x of outlineGeos) x.dispose();
      }
    }
  }

  setOutlineVisible(v) {
    if (this._olv === v) return;
    this._olv = v;
    this.root.traverse((o) => { if (o.material === OUTLINE) o.visible = v; });
  }

  disposeOwn() {
    for (const g of this.ownGeos || []) g.dispose();
    this.ownGeos = [];
  }

  buildHair(head, style, c, covered = false) {
    if (style === 'none') return;
    const base = () => {
      if (!covered) this.part(head, geo('hairTop', () => new RoundedBoxGeometry(0.7, 0.22, 0.64, 2, 0.1)), c, 0, 0.24, -0.02);
      this.part(head, geo('hairBack', () => new RoundedBoxGeometry(0.68, 0.36, 0.18, 2, 0.08)), c, 0, 0.06, -0.24);
    };
    if (['short', 'spiky', 'long', 'bun', 'curly', 'mohawk'].includes(style)) base();
    if (covered && style !== 'long' && style !== 'afro') return;
    if (style === 'spiky') {
      [[-0.2, 0.05], [0, 0.1], [0.2, 0.05], [-0.1, -0.15], [0.12, -0.15]].forEach(([x, z], i) => {
        this.part(head, geo('spike', () => new THREE.ConeGeometry(0.09, 0.26, 6)), c, x, 0.42, z, { rot: [z * 1.5, 0, -x * 1.6 + (i % 2 ? 0.1 : -0.1)] });
      });
    }
    if (style === 'long') {
      this.part(head, geo('hairLong', () => new RoundedBoxGeometry(0.72, 0.7, 0.2, 2, 0.08)), c, 0, -0.14, -0.25);
      for (const side of [-1, 1]) this.part(head, geo('hairSide', () => new RoundedBoxGeometry(0.1, 0.5, 0.36, 2, 0.04)), c, 0.34 * side, -0.05, -0.06);
    }
    if (style === 'afro') this.part(head, geo('afro', () => new THREE.SphereGeometry(0.47, 16, 12)), c, 0, 0.22, -0.1, { scale: [1, 0.88, 0.95] });
    if (style === 'bun') this.part(head, geo('bun', () => new THREE.SphereGeometry(0.15, 12, 10)), c, 0, 0.42, -0.15);
    if (style === 'mohawk') this.part(head, geo('mohawk', () => new RoundedBoxGeometry(0.13, 0.32, 0.62, 2, 0.05)), c, 0, 0.36, -0.03);
    if (style === 'curly') {
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        this.part(head, geo('curl', () => new THREE.SphereGeometry(0.11, 8, 6)), c, Math.cos(a) * 0.25, 0.33, Math.sin(a) * 0.22 - 0.03);
      }
    }
  }

  buildHat(headRef, style, c) {
    if (!style || style === 'none') return;
    let head = headRef;
    if (this.hatLift) { head = new THREE.Group(); head.position.y = this.hatLift; headRef.add(head); }
    if (style === 'cap' || style === 'police') {
      const col = style === 'police' ? c : c;
      this.part(head, geo('capTop', () => half(0.37)), col, 0, 0.19, 0, { scale: [1, 0.66, 1.02] });
      this.part(head, geo('capBrim', () => new RoundedBoxGeometry(0.5, 0.05, 0.3, 1, 0.02)), style === 'police' ? '#111' : darken(col, 0.8), 0, 0.22, 0.36);
      if (style === 'police') this.part(head, geo('badge', () => new THREE.CircleGeometry(0.06, 6)), basic('#ffd166'), 0, 0.32, 0.34, { outline: false });
    }
    if (style === 'beanie') {
      this.part(head, geo('beanie', () => half(0.36)), c, 0, 0.17, 0, { scale: [1, 0.85, 1] });
      this.part(head, geo('beanieRim', () => new THREE.TorusGeometry(0.34, 0.06, 8, 20)), darken(c, 0.8), 0, 0.19, 0, { rot: [Math.PI / 2, 0, 0] });
      this.part(head, geo('pompom', () => new THREE.SphereGeometry(0.09, 8, 6)), '#f8f9fa', 0, 0.5, 0);
    }
    if (style === 'cowboy') {
      this.part(head, geo('cbBrim', () => new THREE.CylinderGeometry(0.62, 0.62, 0.04, 20)), '#8d5524', 0, 0.3, 0);
      this.part(head, geo('cbTop', () => new THREE.CylinderGeometry(0.28, 0.33, 0.3, 16)), '#8d5524', 0, 0.45, 0);
    }
    if (style === 'headphones') {
      this.part(head, geo('hpBand', () => new THREE.TorusGeometry(0.37, 0.035, 8, 20, Math.PI)), '#222', 0, 0.05, 0);
      for (const side of [-1, 1]) this.part(head, geo('hpCup', () => new THREE.CylinderGeometry(0.11, 0.11, 0.08, 14)), '#e63946', 0.36 * side, 0.02, 0, { rot: [0, 0, Math.PI / 2] });
    }
    if (style === 'chef') {
      this.part(head, geo('chefBase', () => new THREE.CylinderGeometry(0.3, 0.3, 0.32, 16)), '#ffffff', 0, 0.42, 0);
      this.part(head, geo('chefTop', () => new THREE.SphereGeometry(0.34, 14, 10)), '#ffffff', 0, 0.64, 0, { scale: [1, 0.6, 1] });
    }
    if (style === 'tophat') {
      this.part(head, geo('thBrim', () => new THREE.CylinderGeometry(0.44, 0.44, 0.04, 20)), '#111', 0, 0.3, 0);
      this.part(head, geo('thTop', () => new THREE.CylinderGeometry(0.27, 0.27, 0.5, 16)), '#111', 0, 0.56, 0);
      this.part(head, geo('thBand', () => new THREE.CylinderGeometry(0.275, 0.275, 0.08, 16)), '#c1121f', 0, 0.36, 0, { outline: false });
    }
    if (style === 'crown') {
      const gold = toon('#ffc300', { emissive: '#7a5c00', emissiveIntensity: 0.4 });
      this.part(head, geo('crownRing', () => new THREE.CylinderGeometry(0.3, 0.32, 0.18, 14, 1, true)), gold, 0, 0.36, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        this.part(head, geo('crownSpike', () => new THREE.ConeGeometry(0.06, 0.16, 5)), gold, Math.cos(a) * 0.29, 0.52, Math.sin(a) * 0.29);
      }
      this.part(head, geo('gem', () => new THREE.OctahedronGeometry(0.05)), '#d00000', 0, 0.38, 0.32, { outline: false });
    }
  }

  buildGlasses(head, style) {
    if (!style || style === 'none') return;
    const z = 0.31;
    if (style === 'round' || style === 'nerd') {
      const thick = style === 'nerd' ? 0.03 : 0.017;
      for (const side of [-1, 1]) {
        this.part(head, geo(`gl${style}`, () => new THREE.TorusGeometry(0.085, thick, 6, style === 'nerd' ? 4 : 16)), '#1b1530', 0.135 * side, 0.04, z, { rot: [0, 0, style === 'nerd' ? Math.PI / 4 : 0], outline: false });
      }
      this.part(head, geo('bridge', () => new THREE.BoxGeometry(0.1, 0.02, 0.02)), '#1b1530', 0, 0.05, z, { outline: false });
    }
    if (style === 'sun') {
      for (const side of [-1, 1]) this.part(head, geo('sunLens', () => new RoundedBoxGeometry(0.21, 0.12, 0.03, 1, 0.03)), '#111', 0.135 * side, 0.05, z, { outline: false });
      this.part(head, geo('bridge', () => new THREE.BoxGeometry(0.1, 0.02, 0.02)), '#111', 0, 0.06, z, { outline: false });
    }
    if (style === 'star') {
      for (const side of [-1, 1]) this.part(head, geo('starLens', () => new THREE.ExtrudeGeometry(starShape(0.12, 0.055), { depth: 0.02, bevelEnabled: false })), '#ff4fa3', 0.14 * side, 0.05, z, { outline: false });
    }
    if (style === 'monocle') {
      this.part(head, geo('monocle', () => new THREE.TorusGeometry(0.09, 0.015, 6, 16)), '#ffc300', 0.135, 0.04, z, { outline: false });
      this.part(head, geo('monoChain', () => new THREE.CylinderGeometry(0.006, 0.006, 0.3, 4)), '#ffc300', 0.2, -0.12, 0.28, { rot: [0, 0, 0.3], outline: false });
    }
  }

  buildAcc(style, hairC) {
    const head = this.head;
    if (style === 'tie') this.part(this.torso, geo('tie', () => new THREE.BoxGeometry(0.075, 0.36, 0.025)), '#9d0208', 0, 0.32, 0.215, { outline: false });
    if (style === 'scarf') this.part(this.torso, geo('scarf', () => new THREE.TorusGeometry(0.24, 0.075, 8, 18)), '#d62828', 0, 0.63, 0, { rot: [Math.PI / 2, 0, 0] });
    if (style === 'backpack') this.part(this.torso, geo('backpack', () => new RoundedBoxGeometry(0.44, 0.5, 0.22, 2, 0.07)), '#3a5a40', 0, 0.32, -0.3);
    if (style === 'mustache') this.part(head, geo('mustache', () => new RoundedBoxGeometry(0.24, 0.06, 0.05, 1, 0.02)), hairC, 0, -0.075, 0.31, { outline: false });
    if (style === 'beard') this.part(head, geo('beard', () => new RoundedBoxGeometry(0.56, 0.24, 0.2, 2, 0.08)), hairC, 0, -0.22, 0.16);
    if (style === 'chain') this.part(this.torso, geo('chain', () => new THREE.TorusGeometry(0.17, 0.025, 6, 20)), toon('#ffc300', { emissive: '#7a5c00', emissiveIntensity: 0.4 }), 0, 0.5, 0.18, { rot: [0.35, 0, 0], outline: false });
    if (style === 'cape') {
      const cape = this.part(this.torso, geo('cape', () => new THREE.PlaneGeometry(0.66, 1.05)), toon('#c1121f', { side: THREE.DoubleSide }), 0, 0.12, -0.23, { rot: [0.12, 0, 0], outline: false });
      this.cape = cape;
    }
  }

  setAppearance(app) { this.build(app); }

  /** anim: ANIM.* ; dt seconds */
  update(dt, anim = 0) {
    this.t += dt;
    this.anim = anim;
    const moving = anim === ANIM.walk || anim === ANIM.run;
    const run = anim === ANIM.run;
    this.move = damp(this.move, moving ? 1 : 0, 10, dt);
    if (moving) this.phase += dt * (run ? 12.5 : 8.2);
    const amp = (run ? 0.95 : 0.6) * this.move;
    const sw = Math.sin(this.phase);
    let legX = [sw * amp, -sw * amp];
    let armX = [-sw * amp * 0.85, sw * amp * 0.85];
    let armZ = [0.08 + (run ? 0.06 : 0), -0.08 - (run ? 0.06 : 0)];
    let bodyY = Math.abs(sw) * (run ? 0.09 : 0.05) * this.move;
    let lean = run ? 0.16 : 0.03 * this.move;
    let headX = 0;
    const breathe = 1 + Math.sin(this.t * 2.2) * 0.015 * (1 - this.move);
    if (anim === ANIM.idle) {
      armX = [Math.sin(this.t * 1.3) * 0.04, -Math.sin(this.t * 1.3) * 0.04];
      this.lookYaw = damp(this.lookYaw, Math.sin(this.t * 0.37) * 0.35, 2, dt);
    } else this.lookYaw = damp(this.lookYaw, 0, 6, dt);
    if (anim === ANIM.sit) { legX = [-1.45, -1.45]; bodyY = -0.42; lean = -0.05; armX = [-0.5, -0.5]; }
    if (anim === ANIM.interact) { armX = [-1.15 + Math.sin(this.t * 14) * 0.12, -1.15 - Math.sin(this.t * 14) * 0.12]; armZ = [0.25, -0.25]; }
    if (anim === ANIM.escorted) { armX = [0.45, 0.45]; armZ = [-0.35, 0.35]; headX = 0.3; lean = 0.08; }
    if (anim === ANIM.air) { legX = [0.55, -0.35]; armZ = [1.0, -1.0]; armX = [-0.3, -0.3]; }
    if (anim === ANIM.cheer) { armZ = [2.4 + Math.sin(this.t * 10) * 0.3, -2.4 - Math.sin(this.t * 10) * 0.3]; armX = [0, 0]; bodyY = Math.abs(Math.sin(this.t * 6)) * 0.12; }
    const k = 14;
    for (let i = 0; i < 2; i++) {
      this.legs[i].rotation.x = damp(this.legs[i].rotation.x, legX[i], k, dt);
      this.arms[i].rotation.x = damp(this.arms[i].rotation.x, armX[i], k, dt);
      this.arms[i].rotation.z = damp(this.arms[i].rotation.z, armZ[i], k, dt);
    }
    this.body.position.y = damp(this.body.position.y, bodyY, 18, dt);
    this.torso.rotation.x = damp(this.torso.rotation.x, lean, 8, dt);
    this.torso.rotation.y = Math.sin(this.phase) * 0.07 * this.move;
    this.torso.scale.y = breathe;
    this.headPivot.rotation.y = this.lookYaw;
    this.headPivot.rotation.x = damp(this.headPivot.rotation.x, headX, 8, dt);
    if (this.cape) this.cape.rotation.x = 0.12 + this.move * (run ? 0.6 : 0.3) + Math.sin(this.t * 6) * 0.04 * this.move;
    // blink
    this.blinkT -= dt;
    const closed = this.blinkT < 0.12 && this.blinkT > 0;
    for (const e of this.eyes) e.scale.y = closed ? 0.15 : 1.35;
    if (this.blinkT <= 0) this.blinkT = 2 + Math.random() * 3.5;
  }

  dispose() { this.root.removeFromParent(); this.disposeOwn(); }
}

/** Random appearance for pedestrians, generated from a seed so every client sees the same person. */
export function npcAppearance(seed, kind = 'ped') {
  const r = new Rng(seed);
  const free = (list) => list.filter((x) => !x.cost).map((x) => x.id);
  if (kind === 'boss') {
    return {
      skin: r.pick(COSMETICS.skin.slice(0, 6)), hair: r.pick(['short', 'none', 'long']), hairColor: r.pick(COSMETICS.hairColor.slice(0, 5)),
      hat: 'none', glasses: 'sun', top: 'suit', topColor: r.pick(['#222222', '#2b2d42', '#3d405b']), bottom: 'pants',
      bottomColor: '#222222', shoes: '#222222', acc: 'none',
    };
  }
  if (kind === 'police') {
    return {
      skin: r.pick(COSMETICS.skin.slice(0, 6)), hair: 'short', hairColor: r.pick(COSMETICS.hairColor.slice(0, 4)), hat: 'none',
      glasses: r.chance(0.3) ? 'sun' : 'none', top: 'jacket', topColor: '#1d3557', bottom: 'pants', bottomColor: '#14213d', shoes: '#111111', acc: 'none',
    };
  }
  return {
    skin: r.pick(COSMETICS.skin.slice(0, 6)), hair: r.pick(free(COSMETICS.hair)), hairColor: r.pick(COSMETICS.hairColor.slice(0, 6)),
    hat: r.chance(0.7) ? 'none' : r.pick(['cap', 'beanie', 'headphones']), glasses: r.chance(0.75) ? 'none' : r.pick(['round', 'sun', 'nerd']),
    top: r.pick(['tshirt', 'tshirt', 'hoodie', 'tank', 'jacket']), topColor: r.pick(COSMETICS.topColor), bottom: r.pick(free(COSMETICS.bottom)),
    bottomColor: r.pick(COSMETICS.bottomColor), shoes: r.pick(COSMETICS.shoes), acc: r.chance(0.75) ? 'none' : r.pick(['backpack', 'scarf', 'mustache', 'beard']),
  };
}

export const DRIVER_APPEARANCE = {
  skin: '#c68642', hair: 'none', hairColor: '#2b1b0e', hat: 'none', glasses: 'sun', top: 'suit', topColor: '#141414',
  bottom: 'pants', bottomColor: '#141414', shoes: '#0b0b0b', acc: 'beard',
};
