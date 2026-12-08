// The lobby garage: van, wardrobe with mirror, gold-token vending machine, room-code board.
import * as THREE from 'three';
import { LOBBY } from '../sim/lobbylayout.js';
import { toon, glow, textTexture, roundRect, VERTEX_TOON } from './materials.js';
import { makeVan, makeCrate } from './props.js';
import { Batcher, compactGroup } from './batch.js';
import { t } from '../i18n.js';

export class LobbyView {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'lobby';
    this.time = 0;
    const W = LOBBY.w / 2, D = LOBBY.d / 2, H = 7;
    const b = new Batcher();
    // floor with painted lines
    b.aabb(-W, -0.2, -D, W, 0, D, '#4b4560');
    for (let x = -W + 4; x < W; x += 6) b.aabb(x - 0.08, 0, -D + 1, x + 0.08, 0.01, -D + 6, '#ffd23f');
    b.aabb(5.5, 0, -6.5, 15.5, 0.012, 3, '#57507a');
    b.aabb(5.5, 0.013, -6.5, 15.5, 0.016, -6.2, '#ffd23f');
    b.aabb(5.5, 0.013, 2.7, 15.5, 0.016, 3, '#ffd23f');
    // rug where players spawn
    b.aabb(-8, 0, 3, 8, 0.02, 10, '#8338ec');
    b.aabb(-7.4, 0.02, 3.6, 7.4, 0.03, 9.4, '#9d5cf5');
    const floor = b.build(VERTEX_TOON, { cast: false });
    this.root.add(floor);

    // walls (no shadows: the sun would otherwise shade the whole room)
    const w = new Batcher();
    const wallC = '#3b3157', ribC = '#463a66';
    w.aabb(-W - 0.5, 0, -D - 0.5, W + 0.5, H, -D, wallC);
    w.aabb(-W - 0.5, 0, D, 4, H, D + 0.5, wallC);
    w.aabb(17, 0, D, W + 0.5, H, D + 0.5, wallC);
    w.aabb(4, 5, D, 17, H, D + 0.5, wallC);
    w.aabb(-W - 0.5, 0, -D, -W, H, D, wallC);
    w.aabb(W, 0, -D, W + 0.5, H, D, wallC);
    for (let x = -W + 1; x < W; x += 1.6) { w.aabb(x, 0, -D - 0.02, x + 0.25, H, -D + 0.08, ribC); }
    for (let z = -D + 1; z < D; z += 1.6) { w.aabb(-W - 0.02, 0, z, -W + 0.08, H, z + 0.25, ribC); w.aabb(W - 0.08, 0, z, W + 0.02, H, z + 0.25, ribC); }
    // skirting and a high window strip
    w.aabb(-W, 0, -D, W, 0.5, -D + 0.12, '#2a2140');
    // ceiling beams
    for (let x = -W; x <= W; x += 6) w.aabb(x - 0.2, H - 0.6, -D, x + 0.2, H - 0.1, D, '#2a2140');
    w.aabb(-W - 0.5, H, -D - 0.5, W + 0.5, H + 0.3, D + 0.5, '#2a2140');
    const walls = w.build(VERTEX_TOON, { cast: false });
    this.root.add(walls);
    // windows high on the walls (night city outside)
    const winMat = toon('#28407a', { emissive: '#1d3f8f', emissiveIntensity: 0.7 });
    for (let x = -W + 3; x < W - 2; x += 6) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.2, 0.1), winMat);
      m.position.set(x + 1, 5.4, -D + 0.12);
      this.root.add(m);
    }
    // ceiling light panels
    const lightMat = glow('#fff4d6', 1.2);
    for (let x = -12; x <= 12; x += 8) for (const z of [-6, 4]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.8), lightMat);
      m.position.set(x, H - 0.65, z);
      this.root.add(m);
    }

    // roller shutter in front of the van (opens when the van leaves)
    this.shutter = new THREE.Group();
    const sh = new Batcher();
    for (let y = 0.25; y < 5; y += 0.5) sh.box(0, y, 0, 13, 0.46, 0.18, y % 1 < 0.5 ? '#8d99ae' : '#7a869c');
    this.shutter.add(sh.build(VERTEX_TOON, { cast: false }));
    this.shutter.position.set(10.5, 0, D + 0.2);
    this.root.add(this.shutter);
    const stripes = new Batcher();
    for (let k = 0; k < 8; k++) stripes.box(4.4 + k * 1.6, 5.2, D - 0.05, 0.7, 0.3, 0.1, k % 2 ? '#ffd23f' : '#1b1530');
    this.root.add(stripes.build(VERTEX_TOON, { cast: false }));

    // the van
    this.van = makeVan();
    this.van.position.set(LOBBY.van.x, 0, LOBBY.van.z);
    this.van.rotation.y = LOBBY.van.ry;
    this.root.add(this.van);
    this.vanStart = this.van.position.clone();
    this.doorOpen = 0;

    this.buildWardrobe();
    this.buildShop();
    this.buildBoard();
    this.buildDecor();
  }

  buildWardrobe() {
    const g = new THREE.Group();
    const add = (geo, c, x, y, z) => { const m = new THREE.Mesh(geo, typeof c === 'string' ? toon(c) : c); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; };
    add(new THREE.BoxGeometry(1.3, 3.2, 3.0), '#8d5524', 0, 1.6, 0);
    add(new THREE.BoxGeometry(0.1, 2.6, 1.35), '#a47148', 0.7, 1.55, -0.7);
    add(new THREE.BoxGeometry(0.1, 2.6, 1.35), '#a47148', 0.7, 1.55, 0.7);
    add(new THREE.BoxGeometry(0.12, 0.3, 0.06), '#ffd23f', 0.78, 1.6, -0.15);
    add(new THREE.BoxGeometry(0.12, 0.3, 0.06), '#ffd23f', 0.78, 1.6, 0.15);
    add(new THREE.BoxGeometry(1.4, 0.2, 3.1), '#6f4518', 0, 3.3, 0);
    // clothes rack next to it
    add(new THREE.BoxGeometry(0.08, 2.2, 0.08), '#adb5bd', 0.9, 1.1, 1.9);
    add(new THREE.BoxGeometry(0.08, 2.2, 0.08), '#adb5bd', 0.9, 1.1, 3.9);
    add(new THREE.BoxGeometry(0.06, 0.06, 2.1), '#adb5bd', 0.9, 2.15, 2.9);
    ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec'].forEach((c, i) => add(new THREE.BoxGeometry(0.5, 0.9, 0.12), c, 0.9, 1.6, 2.1 + i * 0.4));
    const out = compactGroup(g);
    out.position.set(LOBBY.wardrobe.x, 0, LOBBY.wardrobe.z);
    this.root.add(out);
    // mirror
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 1.4), toon('#ffd23f'));
    frame.position.set(LOBBY.mirror.x - 1.1, 1.5, LOBBY.mirror.z + 1.1);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.3, 1.1), toon('#cdeffd', { emissive: '#a2d2ff', emissiveIntensity: 0.35 }));
    glass.position.copy(frame.position);
    this.root.add(frame, glass);
    this.wardrobeLabel = this.label(t('lobby.wardrobe'), LOBBY.wardrobe.x + 0.8, 3.9, LOBBY.wardrobe.z, '#ffd23f');
  }

  buildShop() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 2.8, 2.0), toon('#ffb703'));
    body.position.set(0, 1.4, 0);
    body.castShadow = true;
    g.add(body);
    const front = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.7, 1.4), toon('#2b2d42', { emissive: '#3a86ff', emissiveIntensity: 0.25 }));
    front.position.set(0.66, 1.65, -0.1);
    g.add(front);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 14), glow('#ffd23f', 0.6));
      coin.rotation.z = Math.PI / 2;
      coin.position.set(0.62, 1.15 + r * 0.5, -0.55 + c * 0.45);
      g.add(coin);
    }
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.5), toon('#111'));
    slot.position.set(0.66, 0.55, 0);
    g.add(slot);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.6), new THREE.MeshBasicMaterial({ map: textTexture('🪙 GOLD', { w: 384, h: 120, bg: '#1b1530', fg: '#ffd23f', border: '#ffd23f' }) }));
    sign.position.set(0.67, 2.75, 0);
    sign.rotation.y = Math.PI / 2;
    g.add(sign);
    g.position.set(LOBBY.shop.x, 0, LOBBY.shop.z);
    this.root.add(g);
    this.shopLabel = this.label(t('lobby.shop'), LOBBY.shop.x + 0.8, 3.7, LOBBY.shop.z, '#ffd23f');
  }

  buildBoard() {
    this.boardCanvas = document.createElement('canvas');
    this.boardCanvas.width = 1024; this.boardCanvas.height = 512;
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(10, 5), new THREE.MeshBasicMaterial({ map: this.boardTex }));
    board.position.set(LOBBY.board.x, 3.6, LOBBY.board.z + 0.3);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(10.6, 5.6, 0.2), toon('#1b1530'));
    frame.position.set(LOBBY.board.x, 3.6, LOBBY.board.z + 0.15);
    this.root.add(frame, board);
    this.updateBoard({});
  }

  /** info: { code, online, players: [{name, bot, host, inVan, eliminated}], day, countdown } */
  updateBoard(info) {
    const key = JSON.stringify(info);
    if (key === this.boardKey) return;
    this.boardKey = key;
    const g = this.boardCanvas.getContext('2d');
    const W = 1024, H = 512;
    g.fillStyle = '#231a3d'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffd23f';
    g.font = '64px "Lilita One", Arial Black, sans-serif';
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('MAKE A BUSINESS', 40, 26);
    g.font = '36px "Lilita One", Arial Black, sans-serif';
    g.fillStyle = '#ffffff';
    g.fillText(t('hud.day', { d: info.day || 1 }), 40, 104);
    // room code
    g.fillStyle = '#2f2552';
    roundRect(g, 600, 24, 390, 150, 24); g.fill();
    g.fillStyle = '#c9b8ff'; g.font = '30px "Lilita One", Arial Black, sans-serif'; g.textAlign = 'center';
    g.fillText(t('lobby.code'), 795, 36);
    g.fillStyle = info.online ? '#39ff6a' : '#8d99ae';
    g.font = '78px "Lilita One", Arial Black, sans-serif';
    g.fillText(info.code || '-----', 795, 74);
    // players
    g.textAlign = 'left';
    const list = info.players || [];
    g.font = '30px "Lilita One", Arial Black, sans-serif';
    list.slice(0, 10).forEach((p, i) => {
      const col = i < 5 ? 0 : 1, row = i % 5;
      const x = 40 + col * 480, y = 200 + row * 58;
      g.fillStyle = p.inVan ? '#2a9d8f' : '#3d3363';
      roundRect(g, x, y, 450, 48, 14); g.fill();
      g.fillStyle = p.eliminated ? '#ef476f' : '#ffffff';
      const tag = p.host ? ' ★' : p.bot ? ' 🤖' : '';
      g.fillText(`${p.name}${tag}`, x + 16, y + 8);
      if (p.inVan) { g.fillStyle = '#ffd23f'; g.textAlign = 'right'; g.fillText('🚐', x + 436, y + 8); g.textAlign = 'left'; }
    });
    if (info.countdown != null) {
      g.fillStyle = '#ef476f';
      roundRect(g, 600, 186, 390, 0, 0);
      g.font = '40px "Lilita One", Arial Black, sans-serif';
      g.textAlign = 'center';
      g.fillText(t('lobby.countdown', { s: info.countdown }), 795, 470 - 10);
    }
    this.boardTex.needsUpdate = true;
  }

  buildDecor() {
    const b = new Batcher();
    // crates (match the colliders)
    for (const [x, z, s] of [[13, 9, 1.8], [15, 9, 1.8], [14, 11, 1.6], [13.6, 9.2, 1.2], [16.2, 11, 1.4]]) b.boxB(x, 0, z, s, s, s, '#bc8a5f');
    b.boxB(14, 1.8, 9.2, 1.4, 1.4, 1.4, '#a47148');
    for (const [x, z] of [[-17, 10.3], [-15.6, 10.3], [-14.2, 10.3], [-16.3, 11.8], [-14.9, 11.8]]) {
      b.boxB(x, 0, z, 1.1, 1.3, 1.1, '#d62828');
      b.boxB(x, 1.3, z, 1.12, 0.08, 1.12, '#9d0208');
    }
    // tool shelf on the back wall
    b.boxB(8, 0, -12.4, 6, 0.1, 1, '#6c757d');
    for (const y of [0, 1.1, 2.2]) b.boxB(8, y, -12.4, 6, 0.08, 1, '#adb5bd');
    for (const x of [5.1, 10.9]) b.boxB(x, 0, -12.4, 0.12, 2.4, 1, '#6c757d');
    ['#ef476f', '#118ab2', '#ffd166', '#06d6a0'].forEach((c, i) => b.boxB(5.8 + i * 1.4, 1.18, -12.4, 0.8, 0.6, 0.6, c));
    // sofa near the board
    b.boxB(-11, 0, -10.6, 5, 0.7, 1.6, '#118ab2');
    b.boxB(-11, 0.7, -11.3, 5, 0.9, 0.35, '#0d6e94');
    b.boxB(-13.6, 0, -10.6, 0.4, 1.1, 1.6, '#0d6e94');
    b.boxB(-8.4, 0, -10.6, 0.4, 1.1, 1.6, '#0d6e94');
    // plants
    for (const [x, z] of [[-17, -11.8], [17, -11.8], [-3.5, 11.8], [3.2, 11.8]]) {
      b.boxB(x, 0, z, 0.8, 0.8, 0.8, '#bc6c25');
      b.boxB(x, 0.8, z, 0.6, 1.4, 0.6, '#40916c');
      b.boxB(x, 1.6, z, 1.1, 0.8, 1.1, '#52b788');
    }
    this.root.add(b.build(VERTEX_TOON));
    // neon sign
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(6, 1.5), new THREE.MeshBasicMaterial({ map: textTexture('M.A.B. GARAGE', { w: 768, h: 192, bg: null, fg: '#ff4fd8', size: 120 }), transparent: true }));
    neon.position.set(-10.5, 5.6, -12.8);
    this.root.add(neon);
    const crate = makeCrate(1);
    crate.position.set(-6, 0, -11.5);
    this.root.add(crate);
  }

  label(text, x, y, z, color) {
    const tex = textTexture(text, { w: 512, h: 110, bg: '#1b1530', fg: color, border: color, radius: 30 });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true }));
    s.scale.set(3.2, 0.7, 1);
    s.position.set(x, y, z);
    this.root.add(s);
    return s;
  }

  refreshLabels() {
    for (const [lab, key] of [[this.wardrobeLabel, 'lobby.wardrobe'], [this.shopLabel, 'lobby.shop']]) {
      lab.material.map.dispose();
      lab.material.map = textTexture(t(key), { w: 512, h: 110, bg: '#1b1530', fg: '#ffd23f', border: '#ffd23f', radius: 30 });
      lab.material.needsUpdate = true;
    }
  }

  resetVan() {
    this.van.position.copy(this.vanStart);
    this.van.rotation.y = LOBBY.van.ry;
    this.shutter.position.y = 0;
    this.departT = 0;
  }

  /** depart: 0..1 progress of the van leaving through the shutter. */
  update(dt, { nearVan = false, depart = 0 } = {}) {
    this.time += dt;
    this.doorOpen += ((nearVan || depart > 0 ? 1 : 0) - this.doorOpen) * Math.min(1, dt * 6);
    const door = this.van.userData.door;
    if (door) door.position.z = 0.6 - this.doorOpen * 1.5;
    if (depart > 0) {
      this.shutter.position.y = Math.min(1, depart * 3) * 4.6;
      const k = Math.max(0, depart - 0.25) / 0.75;
      this.van.position.z = this.vanStart.z + k * k * 30;
      for (const w of this.van.userData.wheels) w.rotation.x += dt * 12 * k;
    }
    this.wardrobeLabel.position.y = 3.9 + Math.sin(this.time * 2) * 0.08;
    this.shopLabel.position.y = 3.7 + Math.sin(this.time * 2 + 1) * 0.08;
  }
}
