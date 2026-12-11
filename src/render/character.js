// Original chunky cartoon characters built from primitives, fully customizable, with procedural animation.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { toon, OUTLINE, basic, VERTEX_TOON } from './materials.js';
import { COSMETICS, DEFAULT_APPEARANCE } from '../config.js';
import { Rng, damp } from '../util.js';

export const ANIM = { idle: 0, walk: 1, run: 2, sit: 3, interact: 4, escorted: 5, air: 6, cheer: 7, stunned: 8, grabbed: 9, swing: 10, carry: 11 };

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
    this.opts = { kind: 'player', scale: 1, ...opts, outline: false };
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
      o.scale.setScalar(opts.outlineScale || 1.055);
      m.add(o);
    }
    return m;
  }

  build(app) {
    const a = { ...DEFAULT_APPEARANCE, ...app };
    this.app = a;
    this.disposeOwn();
    this.cape = null;
    this.stars = null;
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

    // ---- legs: short and soft, bean-shaped shoes
    this.hips = new THREE.Group(); this.hips.position.y = 0.8; body.add(this.hips);
    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.16 * side, 0, 0);
      this.hips.add(pivot);
      if (a.bottom === 'pants') {
        this.part(pivot, geo('leg2', () => new THREE.CapsuleGeometry(0.14, 0.36, 6, 14)), bottom, 0, -0.32, 0);
      } else {
        this.part(pivot, geo('thigh2', () => new THREE.CapsuleGeometry(0.15, 0.1, 6, 14)), bottom, 0, -0.13, 0);
        this.part(pivot, geo('shin2', () => new THREE.CapsuleGeometry(0.12, 0.26, 6, 14)), skin, 0, -0.4, 0);
      }
      this.part(pivot, geo('shoe2', () => { const g = new THREE.CapsuleGeometry(0.13, 0.2, 6, 14); g.rotateX(Math.PI / 2); return g; }), shoe, 0, -0.66, 0.07, { scale: [1.05, 0.78, 1] });
      this.legs.push(pivot);
    }
    if (a.bottom === 'skirt') {
      this.part(this.hips, geo('skirt2', () => new THREE.CylinderGeometry(0.32, 0.46, 0.38, 20, 1)), bottom, 0, -0.1, 0);
    }

    // ---- torso: a soft gumdrop
    this.torso = new THREE.Group(); this.torso.position.y = 0.8; body.add(this.torso);
    const torsoColor = topStyle === 'tux' ? '#1d1d24' : top;
    this.part(this.torso, geo('torso2', () => {
      const pts = [];
      const prof = [[0, -0.06], [0.24, -0.04], [0.33, 0.06], [0.36, 0.22], [0.35, 0.4], [0.3, 0.56], [0.2, 0.66], [0, 0.7]];
      for (const [r, y] of prof) pts.push(new THREE.Vector2(r, y));
      const smooth = new THREE.SplineCurve(pts).getPoints(24);
      const g = new THREE.LatheGeometry(smooth, 28);
      g.scale(1, 1, 0.82);
      return g;
    }), torsoColor, 0, 0, 0);
    const front = 0.29;
    if (topStyle === 'suit' || topStyle === 'tux' || topStyle === 'jacket') {
      this.part(this.torso, geo('shirt3', () => new THREE.ConeGeometry(0.11, 0.24, 3)), '#f8f9fa', 0, 0.55, front - 0.045, { rot: [-0.25, 0, Math.PI], scale: [1, 1, 0.3], outline: false });
      if (topStyle === 'suit') this.part(this.torso, geo('tie3', () => new THREE.CapsuleGeometry(0.03, 0.2, 4, 8)), '#9d0208', 0, 0.42, front - 0.005, { rot: [-0.18, 0, 0], scale: [1, 1, 0.45], outline: false });
      if (topStyle === 'tux') {
        this.part(this.torso, geo('bow', () => new THREE.ConeGeometry(0.06, 0.12, 4)), '#111', -0.055, 0.55, front + 0.01, { rot: [0, 0, -Math.PI / 2], outline: false });
        this.part(this.torso, geo('bow', () => new THREE.ConeGeometry(0.06, 0.12, 4)), '#111', 0.055, 0.55, front + 0.01, { rot: [0, 0, Math.PI / 2], outline: false });
      }
    }
    if (topStyle === 'hoodie') {
      this.part(this.torso, geo('hood2', () => new THREE.TorusGeometry(0.2, 0.085, 10, 20)), darken(top, 0.85), 0, 0.62, -0.13, { rot: [Math.PI / 2.4, 0, 0] });
      this.part(this.torso, geo('pocket2', () => new THREE.CapsuleGeometry(0.06, 0.22, 4, 8)), darken(top, 0.85), 0, 0.14, front - 0.01, { rot: [0, 0, Math.PI / 2], scale: [1, 1, 0.35], outline: false });
    }
    if (topStyle === 'tank') {
      for (const side of [-1, 1]) this.part(this.torso, geo('strap2', () => new THREE.CapsuleGeometry(0.04, 0.12, 4, 8)), top, 0.17 * side, 0.6, 0.12, { rot: [Math.PI / 2.6, 0, 0], outline: false });
    }

    // ---- arms with big mitten hands
    this.arms = [];
    const fullSleeve = ['hoodie', 'jacket', 'suit', 'tux'].includes(topStyle);
    const sleeveColor = topStyle === 'tux' ? '#1d1d24' : top;
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(0.36 * side, 0.52, 0);
      this.torso.add(pivot);
      const armGeo = geo('arm2', () => { const g = new THREE.CapsuleGeometry(0.1, 0.3, 6, 12); return g; });
      if (fullSleeve) this.part(pivot, armGeo, sleeveColor, 0, -0.22, 0);
      else {
        this.part(pivot, armGeo, skin, 0, -0.22, 0);
        if (topStyle === 'tshirt') this.part(pivot, geo('sleeve2', () => new THREE.CapsuleGeometry(0.12, 0.08, 6, 12)), top, 0, -0.06, 0);
      }
      const hand = new THREE.Group();
      hand.position.set(0, -0.5, 0.02);
      pivot.add(hand);
      this.part(hand, geo('palm', () => new THREE.SphereGeometry(0.13, 16, 12)), skin, 0, 0, 0, { scale: [1, 1.05, 0.85] });
      this.part(hand, geo('thumb', () => new THREE.CapsuleGeometry(0.045, 0.07, 4, 8)), skin, -0.11 * side, 0.03, 0.05, { rot: [0.4, 0, 0.9 * side] });
      for (const fx of [-0.06, 0, 0.06]) this.part(hand, geo('finger', () => new THREE.CapsuleGeometry(0.038, 0.08, 4, 8)), skin, fx * side, -0.12, 0.03, { outline: false });
      this.arms.push(pivot);
      if (side === 1) this.handR = hand;
    }
    if (kind === 'boss') {
      // businessman briefcase
      this.part(this.arms[1], geo('case', () => new RoundedBoxGeometry(0.42, 0.3, 0.12, 2, 0.03)), '#6f4518', 0, -0.76, 0.02);
    }

    // ---- head: round, with big cartoon eyes
    this.headPivot = new THREE.Group(); this.headPivot.position.y = 0.66; this.torso.add(this.headPivot);
    const head = new THREE.Group(); head.position.y = 0.3; this.headPivot.add(head);
    this.head = head;
    this.part(head, geo('head2', () => new THREE.SphereGeometry(0.36, 32, 24)), skin, 0, 0, 0, { scale: [1, 0.94, 0.9], outlineScale: 1.05 });
    this.eyes = [];
    for (const side of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(0.13 * side, 0.04, 0.27);
      head.add(e);
      this.part(e, geo('eyeWhite', () => new THREE.SphereGeometry(0.085, 16, 12)), basic('#ffffff'), 0, 0, 0, { scale: [1, 1.18, 0.55], outline: false });
      this.part(e, geo('pupil', () => new THREE.SphereGeometry(0.05, 12, 10)), basic('#1b1530'), 0.008 * side, -0.006, 0.035, { scale: [1, 1.2, 0.6], outline: false });
      this.part(e, geo('shine2', () => new THREE.SphereGeometry(0.016, 6, 4)), basic('#ffffff'), 0.02, 0.025, 0.06, { outline: false });
      this.eyes.push(e);
      this.part(head, geo('brow2', () => new THREE.CapsuleGeometry(0.018, 0.09, 4, 8)), darken(hairC, 0.8), 0.13 * side, 0.165, 0.29, { rot: [0, 0, Math.PI / 2 - 0.12 * side], outline: false });
    }
    this.part(head, geo('nose2', () => new THREE.SphereGeometry(0.045, 10, 8)), darken(skin, 0.88), 0, -0.04, 0.32, { outline: false });
    this.mouth = this.part(head, geo('mouth2', () => new THREE.TorusGeometry(0.06, 0.014, 6, 14, Math.PI)), '#7a1f2b', 0, -0.13, 0.295, { rot: [0, 0, Math.PI], outline: false });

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
    const keep = new Set([...this.eyes, this.cape, this.held].filter(Boolean));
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
    const cap = geo('hairCap', () => new THREE.SphereGeometry(0.38, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const base = () => {
      if (!covered) this.part(head, cap, c, 0, 0.03, -0.015, { scale: [1, 0.92, 0.95] });
      this.part(head, geo('hairBack2', () => new THREE.SphereGeometry(0.36, 24, 16, 0, Math.PI * 2, Math.PI * 0.35, Math.PI * 0.4)), c, 0, 0.02, -0.04, { scale: [1.02, 0.95, 0.92] });
    };
    if (['short', 'spiky', 'long', 'bun', 'curly', 'mohawk'].includes(style)) base();
    if (covered && style !== 'long' && style !== 'afro') return;
    if (style === 'short') {
      this.part(head, geo('fringe', () => new THREE.CapsuleGeometry(0.06, 0.32, 4, 10)), c, 0, 0.25, 0.25, { rot: [0.5, 0, Math.PI / 2] });
    }
    if (style === 'spiky') {
      [[-0.18, 0.08], [0, 0.12], [0.18, 0.08], [-0.1, -0.12], [0.12, -0.12]].forEach(([x, z], i) => {
        this.part(head, geo('spike2', () => new THREE.ConeGeometry(0.1, 0.26, 10)), c, x, 0.4, z, { rot: [z * 1.6, 0, -x * 1.7 + (i % 2 ? 0.1 : -0.1)] });
      });
    }
    if (style === 'long') {
      this.part(head, geo('hairLong2', () => new THREE.CapsuleGeometry(0.17, 0.4, 6, 14)), c, 0, -0.2, -0.22, { scale: [1.9, 1, 0.75] });
      for (const side of [-1, 1]) this.part(head, geo('hairSide2', () => new THREE.CapsuleGeometry(0.07, 0.32, 4, 10)), c, 0.33 * side, -0.1, 0.02);
    }
    if (style === 'afro') this.part(head, geo('afro', () => new THREE.SphereGeometry(0.47, 20, 14)), c, 0, 0.2, -0.08, { scale: [1, 0.88, 0.95] });
    if (style === 'bun') this.part(head, geo('bun', () => new THREE.SphereGeometry(0.15, 14, 10)), c, 0, 0.4, -0.16);
    if (style === 'mohawk') this.part(head, geo('mohawk2', () => new THREE.CapsuleGeometry(0.06, 0.45, 4, 10)), c, 0, 0.36, -0.03, { rot: [Math.PI / 2, 0, 0], scale: [1, 1, 2.2] });
    if (style === 'curly') {
      for (let i = 0; i < 10; i++) {
        const a2 = (i / 10) * Math.PI * 2;
        this.part(head, geo('curl', () => new THREE.SphereGeometry(0.11, 10, 8)), c, Math.cos(a2) * 0.25, 0.3, Math.sin(a2) * 0.22 - 0.03);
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
    if (style === 'tie') this.part(this.torso, geo('tie3', () => new THREE.CapsuleGeometry(0.03, 0.2, 4, 8)), '#9d0208', 0, 0.42, 0.285, { rot: [-0.18, 0, 0], scale: [1, 1, 0.45], outline: false });
    if (style === 'scarf') this.part(this.torso, geo('scarf2', () => new THREE.TorusGeometry(0.22, 0.08, 10, 22)), '#d62828', 0, 0.62, 0, { rot: [Math.PI / 2, 0, 0], scale: [1, 0.85, 1] });
    if (style === 'backpack') this.part(this.torso, geo('backpack2', () => new RoundedBoxGeometry(0.44, 0.5, 0.22, 4, 0.1)), '#3a5a40', 0, 0.32, -0.34);
    if (style === 'mustache') this.part(head, geo('mustache2', () => new THREE.CapsuleGeometry(0.03, 0.16, 4, 8)), hairC, 0, -0.085, 0.315, { rot: [0, 0, Math.PI / 2], outline: false });
    if (style === 'beard') this.part(head, geo('beard2', () => new THREE.SphereGeometry(0.3, 20, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)), hairC, 0, -0.06, 0.06, { scale: [1.05, 0.9, 0.95] });
    if (style === 'chain') this.part(this.torso, geo('chain', () => new THREE.TorusGeometry(0.17, 0.025, 6, 20)), toon('#ffc300', { emissive: '#7a5c00', emissiveIntensity: 0.4 }), 0, 0.5, 0.24, { rot: [0.35, 0, 0], outline: false });
    if (style === 'cape') {
      const cape = this.part(this.torso, geo('cape', () => new THREE.PlaneGeometry(0.66, 1.05)), toon('#c1121f', { side: THREE.DoubleSide }), 0, 0.12, -0.31, { rot: [0.12, 0, 0], outline: false });
      this.cape = cape;
    }
  }

  setAppearance(app) { const held = this.heldKind; this.build(app); this.held = null; this.heldKind = null; if (held) this.setHeld(held); }

  /** Something in the right hand: 'bat' or null. */
  setHeld(kind) {
    if (this.heldKind === kind) return;
    if (this.held) { this.held.removeFromParent(); this.held = null; }
    this.heldKind = kind;
    if (kind === 'box' && this.handR) {
      // a delivery box carried with both hands, in front of the chest
      const g = new THREE.Mesh(geo('heldBox', () => new THREE.BoxGeometry(0.5, 0.36, 0.42)), toon('#c8955a'));
      const tape = new THREE.Mesh(geo('heldTape', () => new THREE.BoxGeometry(0.52, 0.06, 0.1)), toon('#e9d8a6'));
      tape.position.y = 0.17;
      g.add(tape);
      g.position.set(0, 1.05, 0.42);
      g.castShadow = true;
      this.root.add(g);
      this.held = g;
      return;
    }
    if (kind === 'bat' && this.handR) {
      const g = new THREE.Group();
      const grip = new THREE.Mesh(geo('batGrip', () => new THREE.CylinderGeometry(0.04, 0.045, 0.3, 10)), toon('#1b1530'));
      const barrel = new THREE.Mesh(geo('batBarrel', () => new THREE.CapsuleGeometry(0.085, 0.62, 6, 12)), toon('#ff4d6d'));
      grip.position.y = 0; barrel.position.y = 0.5;
      g.add(grip, barrel);
      g.rotation.x = Math.PI / 2 + 0.3;
      g.position.set(0, -0.02, 0.05);
      for (const m of g.children) { m.castShadow = true; if (this.opts.outline) { const o = new THREE.Mesh(m.geometry, OUTLINE); o.scale.setScalar(1.08); m.add(o); } }
      this.handR.add(g);
      this.held = g;
    }
  }

  /** Little stars circling the head while stunned. */
  setStunned(v) {
    if (v && !this.stars) {
      const g = new THREE.Group();
      const geoS = geo('stunStar', () => new THREE.ExtrudeGeometry(starShape(0.08, 0.035), { depth: 0.03, bevelEnabled: false }));
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(geoS, basic('#ffd23f'));
        const a = (i / 3) * Math.PI * 2;
        m.position.set(Math.cos(a) * 0.32, 0, Math.sin(a) * 0.32);
        g.add(m);
      }
      g.position.y = 0.42;
      this.head.add(g);
      this.stars = g;
    }
    if (this.stars) this.stars.visible = !!v;
  }

  /** Height of the seat under the hips when sitting (feet on the floor), from the character's origin. */
  get sitHip() { return 0.12; }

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
    if (anim === ANIM.stunned) { armZ = [0.9 + Math.sin(this.t * 7) * 0.25, -0.9 - Math.sin(this.t * 7 + 1) * 0.25]; armX = [-0.3, -0.3]; headX = Math.sin(this.t * 5) * 0.25; lean = Math.sin(this.t * 3) * 0.12; }
    if (anim === ANIM.grabbed) { armZ = [2.6, -2.6]; armX = [0, 0]; legX = [Math.sin(this.t * 9) * 0.5, -Math.sin(this.t * 9) * 0.5]; bodyY = 0.05; }
    if (anim === ANIM.carry) { armX = [-1.45, -1.45]; armZ = [0.25, -0.25]; }
    if (anim === ANIM.swing) {
      if (this.prevAnim !== ANIM.swing) this.swingT = 0;
      this.swingT += dt;
      const k = Math.min(1, this.swingT / 0.28);
      armX = [-0.4, -2.3 + k * 3.1]; armZ = [0.1, -0.35]; lean = 0.1 + k * 0.1;
    }
    this.prevAnim = anim;
    if (this.stars?.visible) this.stars.rotation.y += dt * 5;
    const k = 14;
    for (let i = 0; i < 2; i++) {
      this.legs[i].rotation.x = damp(this.legs[i].rotation.x, legX[i], k, dt);
      this.arms[i].rotation.x = anim === ANIM.swing ? armX[i] : damp(this.arms[i].rotation.x, armX[i], k, dt);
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
    for (const e of this.eyes) e.scale.y = closed ? 0.12 : 1;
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
