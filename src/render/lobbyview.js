// The lobby: the M.A.B. headquarters garage. Polished concrete, brick, warm pendant lights, neon, a lounge,
// lockers with a mirror, the gold-token vending machine, a workshop corner and the van, parked with its door open.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { LOBBY, vanToWorld, BAT_RACK } from '../sim/lobbylayout.js';
import { roundRect, FACADE, SURF } from './materials.js';
import { makeVan } from './props.js';
import { Batcher } from './batch.js';
import { Character, DRIVER_APPEARANCE, ANIM } from './character.js';
import { iconImage } from '../ui/icons.js';
import { t } from '../i18n.js';

const W = LOBBY.w / 2, D = LOBBY.d / 2, H = LOBBY.h;
const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
const PAINT = '#d9b44a'; // floor-marking yellow, as on the parking lines

// ------------------------------------------------------------------ procedural textures
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { repeat = null, srgb = true } = {}) {
  const t2 = new THREE.CanvasTexture(c);
  if (srgb) t2.colorSpace = THREE.SRGBColorSpace;
  t2.anisotropy = 8;
  if (repeat) { t2.wrapS = t2.wrapT = THREE.RepeatWrapping; t2.repeat.set(...repeat); }
  return t2;
}
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function concreteTexture() {
  const [c, g] = canvas(1024, 1024);
  const r = rand(7);
  g.fillStyle = '#6f6a66'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 260; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 30 + r() * 160;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const dark = r() < 0.5;
    grd.addColorStop(0, dark ? 'rgba(40,36,34,0.10)' : 'rgba(150,144,138,0.10)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(30,28,26,0.18)' : 'rgba(190,184,176,0.14)';
    g.fillRect(r() * 1024, r() * 1024, 1 + r() * 2, 1 + r() * 2);
  }
  // saw-cut joints every quarter of the tile
  g.strokeStyle = 'rgba(25,22,20,0.55)'; g.lineWidth = 3;
  for (let k = 0; k <= 1024; k += 512) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 1024); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(1024, k); g.stroke(); }
  // a few hairline cracks
  g.strokeStyle = 'rgba(30,26,24,0.35)'; g.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    let x = r() * 1024, y = r() * 1024;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); }
    g.stroke();
  }
  return tex(c, { repeat: [36 / 8, 26 / 8] });
}

function brickTexture() {
  const [c, g] = canvas(1024, 512);
  const [b, gb] = canvas(1024, 512);
  const r = rand(11);
  g.fillStyle = '#5a4a42'; g.fillRect(0, 0, 1024, 512);
  gb.fillStyle = '#000'; gb.fillRect(0, 0, 1024, 512);
  const bw = 128, bh = 42, m = 7;
  for (let row = 0; row * bh < 512; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let col = -1; col * bw < 1024 + bw; col++) {
      const x = col * bw + off + m / 2, y = row * bh + m / 2;
      const tone = r();
      const base = new THREE.Color().setHSL(0.03 + r() * 0.03, 0.42 + r() * 0.15, 0.26 + tone * 0.12);
      g.fillStyle = `#${base.getHexString()}`;
      g.fillRect(x, y, bw - m, bh - m);
      for (let k = 0; k < 40; k++) {
        g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,200,0.07)';
        g.fillRect(x + r() * (bw - m), y + r() * (bh - m), 2 + r() * 5, 1 + r() * 3);
      }
      gb.fillStyle = `rgb(${200 + tone * 55 | 0},${200 + tone * 55 | 0},${200 + tone * 55 | 0})`;
      gb.fillRect(x + 1, y + 1, bw - m - 2, bh - m - 2);
    }
  }
  return { map: tex(c, { repeat: [1, 1] }), bump: tex(b, { repeat: [1, 1], srgb: false }) };
}

function metalPanelTexture() {
  const [c, g] = canvas(512, 512);
  const r = rand(5);
  g.fillStyle = '#4b5361'; g.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    const grd = g.createLinearGradient(x, 0, x + 32, 0);
    grd.addColorStop(0, '#3d4450'); grd.addColorStop(0.45, '#6a7382'); grd.addColorStop(0.55, '#5b6371'); grd.addColorStop(1, '#3a404b');
    g.fillStyle = grd; g.fillRect(x, 0, 32, 512);
  }
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '20,20,25' : '200,200,210'},0.08)`; g.fillRect(r() * 512, r() * 512, 1, 6 + r() * 30); }
  return tex(c, { repeat: [6, 1.4] });
}

function woodTexture(base = '#8a5a35') {
  const [c, g] = canvas(512, 512);
  const r = rand(3);
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    g.fillStyle = `rgba(${r() < 0.5 ? '40,20,8' : '255,220,170'},${0.04 + r() * 0.08})`;
    g.fillRect(0, y + Math.sin(y * 0.05) * 3, 512, 1 + r() * 2);
  }
  for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(50,25,10,0.25)'; g.beginPath(); g.ellipse(r() * 512, r() * 512, 14 + r() * 10, 5, 0, 0, Math.PI * 2); g.fill(); }
  return tex(c, { repeat: [1, 1] });
}

function rugTexture() {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#7a2e2e'; g.fillRect(0, 0, 1024, 512);
  g.strokeStyle = '#e9c46a'; g.lineWidth = 14; g.strokeRect(26, 26, 972, 460);
  g.strokeStyle = '#1b1530'; g.lineWidth = 6; g.strokeRect(48, 48, 928, 416);
  for (let x = 90; x < 960; x += 96) {
    for (let y = 100; y < 430; y += 96) {
      g.fillStyle = (x + y) % 192 ? '#c4553f' : '#e9c46a';
      g.beginPath(); g.moveTo(x, y - 34); g.lineTo(x + 34, y); g.lineTo(x, y + 34); g.lineTo(x - 34, y); g.closePath(); g.fill();
    }
  }
  const r = rand(9);
  for (let i = 0; i < 12000; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.12})`; g.fillRect(r() * 1024, r() * 512, 1, 1); }
  return tex(c);
}

function logoTexture() {
  const [c, g] = canvas(1024, 1024);
  g.translate(512, 512);
  g.fillStyle = 'rgba(28,32,37,0.9)'; g.beginPath(); g.arc(0, 0, 470, 0, Math.PI * 2); g.fill();
  g.strokeStyle = PAINT; g.lineWidth = 16; g.beginPath(); g.arc(0, 0, 440, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 408, 0, Math.PI * 2); g.stroke();
  g.fillStyle = PAINT; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 250px ${FONT}`; g.fillText('M.A.B.', 0, -40);
  g.letterSpacing = '10px'; g.font = `600 62px ${FONT}`; g.fillText('MAKE A BUSINESS', 5, 136);
  g.letterSpacing = '8px'; g.font = `500 40px ${FONT}`; g.globalAlpha = 0.75; g.fillText('HEADQUARTERS', 4, 214);
  g.globalAlpha = 1; g.letterSpacing = '0px';
  // worn by tyres and boots
  const r = rand(4);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 14000; i++) { g.fillStyle = `rgba(0,0,0,${0.15 + r() * 0.55})`; g.fillRect(r() * 1024 - 512, r() * 1024 - 512, 1 + r() * 3, 1 + r() * 2); }
  g.globalCompositeOperation = 'source-over';
  return tex(c);
}

function pegboardTexture() {
  const [c, g] = canvas(1024, 512);
  g.fillStyle = '#b08354'; g.fillRect(0, 0, 1024, 512);
  g.fillStyle = 'rgba(60,35,15,0.6)';
  for (let x = 16; x < 1024; x += 32) for (let y = 16; y < 512; y += 32) { g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); }
  // tool silhouettes
  g.fillStyle = '#2b2d38';
  const tool = (x, y, w, h, rot) => { g.save(); g.translate(x, y); g.rotate(rot); roundRect(g, -w / 2, -h / 2, w, h, Math.min(w, h) / 2.2); g.fill(); g.restore(); };
  tool(120, 250, 26, 260, 0.1); tool(120, 140, 80, 34, 0.1);
  tool(230, 260, 22, 240, -0.05); tool(300, 250, 22, 220, 0.05); tool(370, 260, 22, 240, 0);
  tool(520, 230, 260, 60, 0.0); tool(480, 330, 60, 140, 0);
  g.fillStyle = '#c1121f'; tool(700, 260, 40, 200, 0.2); g.fillStyle = '#2b2d38'; tool(700, 150, 110, 40, 0.2);
  g.fillStyle = '#ffd23f'; tool(860, 260, 140, 140, 0.0); g.fillStyle = '#2b2d38'; g.beginPath(); g.arc(860, 260, 34, 0, Math.PI * 2); g.fill();
  return tex(c);
}

/** Wall posters: a skyline print, a sales chart pinned up, a city map with a pin. */
function posterTexture(kind) {
  const [c, g] = canvas(512, 720);
  const r = rand(kind.length * 7 + 3);
  if (kind === 'skyline') {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 512, 720);
    const x0 = 34, y0 = 34, w = 444, hh = 560;
    const sky = g.createLinearGradient(0, y0, 0, y0 + hh);
    sky.addColorStop(0, '#d98b62'); sky.addColorStop(0.55, '#efc497'); sky.addColorStop(1, '#f3dfc4');
    g.fillStyle = sky; g.fillRect(x0, y0, w, hh);
    g.fillStyle = '#f8ecd6'; g.beginPath(); g.arc(320, 330, 70, 0, Math.PI * 2); g.fill();
    for (const [col, base, hmin, hmax, lit] of [['#a5847c', 470, 90, 230, 0], ['#5b5560', 560, 60, 260, 0.35], ['#34323b', y0 + hh, 40, 170, 0.5]]) {
      let x = x0;
      while (x < x0 + w) {
        const bw = 26 + r() * 52, bh = hmin + r() * (hmax - hmin);
        g.fillStyle = col; g.fillRect(x, base - bh, Math.min(bw, x0 + w - x), y0 + hh - base + bh);
        if (lit) {
          g.fillStyle = 'rgba(255,214,150,0.8)';
          for (let wy = base - bh + 10; wy < base - 8; wy += 16) for (let wx = x + 6; wx < x + bw - 8; wx += 12) if (r() < lit * 0.5) g.fillRect(wx, wy, 5, 7);
          g.fillStyle = col;
        }
        x += bw + 2;
      }
    }
    g.fillStyle = '#2c2a30'; g.font = `600 52px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.letterSpacing = '6px'; g.fillText('DOWNTOWN', 259, 650); g.letterSpacing = '0px';
  } else if (kind === 'chart') {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, 512, 720);
    g.fillStyle = '#24548c'; g.fillRect(0, 0, 512, 84);
    g.fillStyle = '#f4f5f1'; g.font = `600 44px ${FONT}`; g.textBaseline = 'middle'; g.fillText('Q1 Q2 Q3 Q4', 32, 44);
    g.strokeStyle = 'rgba(40,44,50,0.16)'; g.lineWidth = 2;
    for (let y = 140; y <= 620; y += 60) { g.beginPath(); g.moveTo(40, y); g.lineTo(472, y); g.stroke(); }
    const vals = [0.28, 0.34, 0.31, 0.45, 0.52, 0.49, 0.66, 0.78];
    vals.forEach((v, i) => { g.fillStyle = i === vals.length - 1 ? '#2f8a57' : '#8aa4c2'; g.fillRect(56 + i * 52, 620 - v * 460, 34, v * 460); });
    g.strokeStyle = '#c03a30'; g.lineWidth = 5; g.beginPath();
    vals.forEach((v, i) => { const x = 73 + i * 52, y = 600 - v * 470; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
    g.fillStyle = '#6b7178'; g.font = `500 26px ${FONT}`; g.textAlign = 'center';
    vals.forEach((_, i) => g.fillText(String(i + 1), 73 + i * 52, 660));
    g.fillStyle = '#c03a30'; g.beginPath(); g.arc(256, 20, 12, 0, Math.PI * 2); g.fill(); // pin
  } else {
    // city map with a pin on the shop
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, 512, 720);
    g.fillStyle = '#8ea56b'; g.fillRect(30, 30, 452, 600);
    g.fillStyle = '#454a51'; g.fillRect(60, 60, 392, 540);
    const cols = ['#cfc9bf', '#c8c1b5', '#bdb7ae', '#a9bd85', '#89ab62'];
    for (let bx = 0; bx < 4; bx++) for (let by = 0; by < 6; by++) {
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      g.fillRect(72 + bx * 96, 72 + by * 88, 80, 72);
    }
    g.fillStyle = '#6fa8c4'; g.beginPath(); g.ellipse(360, 520, 40, 26, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(214, 318, 16, 6, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#c03a30'; g.beginPath(); g.arc(210, 268, 22, Math.PI * 0.85, Math.PI * 2.15); g.lineTo(210, 316); g.closePath(); g.fill();
    g.fillStyle = '#f4f1ea'; g.beginPath(); g.arc(210, 268, 8, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2c2a30'; g.font = `600 40px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', 446, 676);
    g.beginPath(); g.moveTo(446, 640); g.lineTo(458, 660); g.lineTo(434, 660); g.closePath(); g.fill();
  }
  return tex(c);
}

/** A foam bat standing on its knob: handle at the bottom, fat barrel on top (local y up, 0..0.95). */
export function batGeometry() {
  const pts = [[0, 0], [0.05, 0], [0.055, 0.03], [0.035, 0.05], [0.032, 0.3], [0.05, 0.45], [0.085, 0.65], [0.095, 0.88], [0.07, 0.94], [0, 0.95]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(pts, 14);
}

function batSignTexture() {
  const [c, g] = canvas(512, 128);
  g.fillStyle = '#1d2329'; roundRect(g, 4, 4, 504, 120, 12); g.fill();
  g.strokeStyle = 'rgba(233,228,216,0.7)'; g.lineWidth = 3; roundRect(g, 12, 12, 488, 104, 7); g.stroke();
  g.fillStyle = '#f2efe8'; g.font = `600 ${t('lobby.bats').length > 12 ? 50 : 60}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.letterSpacing = '2px'; g.fillText(t('lobby.bats'), 257, 66); g.letterSpacing = '0px';
  return tex(c);
}

function mirrorTexture() {
  const [c, g] = canvas(256, 512);
  const grd = g.createLinearGradient(0, 0, 256, 512);
  grd.addColorStop(0, '#dfeefa'); grd.addColorStop(0.5, '#b9d3ea'); grd.addColorStop(1, '#8fb0cf');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 512);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (const [x, w] of [[40, 34], [96, 12], [150, 46]]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w - 160, 512); g.lineTo(x - 160, 512); g.closePath(); g.fill(); }
  return tex(c);
}

function neonTexture(lines, colors) {
  const [c, g] = canvas(1024, 384);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((ln, i) => {
    const y = lines.length === 1 ? 192 : 120 + i * 160;
    g.font = `600 ${i === 0 ? 160 : 92}px ${FONT}`;
    g.shadowColor = colors[i]; g.shadowBlur = 34;
    g.strokeStyle = colors[i]; g.lineWidth = 10; g.strokeText(ln, 512, y);
    g.shadowBlur = 12; g.fillStyle = colors[i]; g.fillText(ln, 512, y);
    g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillText(ln, 512, y);
  });
  return tex(c);
}

/** Wall sign: dark plate, icon, label. */
function signTexture(text, iconName, color) {
  const [c, g] = canvas(768, 192);
  const draw = () => {
    g.clearRect(0, 0, 768, 192);
    g.fillStyle = '#1d2329'; roundRect(g, 4, 4, 760, 184, 16); g.fill();
    g.strokeStyle = 'rgba(233,228,216,0.55)'; g.lineWidth = 4; roundRect(g, 14, 14, 740, 164, 9); g.stroke();
    const img = iconImage(iconName, 192);
    if (img.complete && img.naturalWidth) g.drawImage(img, 40, 36, 120, 120);
    else img.addEventListener('load', () => { draw(); out.needsUpdate = true; }, { once: true });
    g.fillStyle = '#f2efe8'; g.font = `600 ${text.length > 14 ? 62 : 76}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text, 186, 98);
  };
  const out = tex(c);
  draw();
  return out;
}

// ------------------------------------------------------------------ the room
export class LobbyView {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'lobby';
    this.time = 0;
    this.mats = this.makeMaterials();
    this.paint = new Batcher();   // painted / plastic things (vertex coloured)
    this.metal = new Batcher();   // steel, chrome
    this.soft = new Batcher();    // fabric, leather, plants
    this.buildShell();
    this.buildYard();
    this.buildLights();
    this.buildBoard();
    this.buildNeon();
    this.buildLounge();
    this.buildWardrobe();
    this.buildShop();
    this.buildWorkshop();
    this.buildDecor();
    this.buildBatRack();
    this.buildVan();
    for (const [b, m] of [[this.paint, this.mats.paint], [this.metal, this.mats.metal], [this.soft, this.mats.soft]]) {
      if (b.count) this.root.add(b.build(m, { cast: true }));
    }
  }

  makeMaterials() {
    const brick = brickTexture();
    const brickWall = (rx, ry) => {
      const map = brick.map.clone(); map.repeat.set(rx, ry); map.needsUpdate = true;
      const bump = brick.bump.clone(); bump.repeat.set(rx, ry); bump.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.2, roughness: 0.92 });
    };
    return {
      floor: new THREE.MeshStandardMaterial({ map: concreteTexture(), roughness: 0.46, metalness: 0.02, envMapIntensity: 0.32 }),
      brickBack: brickWall(9, 4), brickSide: brickWall(6.5, 4), brickFront: brickWall(5.5, 4),
      metalWall: new THREE.MeshStandardMaterial({ map: metalPanelTexture(), roughness: 0.5, metalness: 0.55, envMapIntensity: 0.6 }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#1e1c22', roughness: 0.95 }),
      wood: new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.55 }),
      woodDark: new THREE.MeshStandardMaterial({ map: woodTexture('#5a3a22'), roughness: 0.6 }),
      rug: new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 1 }),
      logo: new THREE.MeshStandardMaterial({ map: logoTexture(), color: '#b9b2a6', transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
      peg: new THREE.MeshStandardMaterial({ map: pegboardTexture(), roughness: 0.8 }),
      paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.85, envMapIntensity: 1.0 }),
      soft: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
      leather: new THREE.MeshStandardMaterial({ color: '#7b3f24', roughness: 0.45, metalness: 0.05, envMapIntensity: 0.5 }),
      mirror: new THREE.MeshBasicMaterial({ map: mirrorTexture(), transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending }),
      glass: new THREE.MeshStandardMaterial({ color: '#9fc6e8', roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.25, envMapIntensity: 1.2 }),
      bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe2a8').multiplyScalar(2.2), toneMapped: false }),
      led: new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3d6').multiplyScalar(1.6), toneMapped: false }),
    };
  }

  /** A mesh with its own material (textured things). */
  mesh(geo, mat, x, y, z, { rx = 0, ry = 0, rz = 0, cast = true, receive = true } = {}) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = cast; m.receiveShadow = receive;
    this.root.add(m);
    return m;
  }

  // ------------------------------------------------------------------ floor, walls, ceiling
  buildShell() {
    const M = this.mats;
    this.mesh(new THREE.PlaneGeometry(W * 2, D * 2), M.floor, 0, 0, 0, { rx: -Math.PI / 2, cast: false });
    // walls (they don't cast shadows: the key light would darken the room)
    const wall = (w, h, mat, x, y, z, ry) => this.mesh(new THREE.PlaneGeometry(w, h), mat, x, y, z, { ry, cast: false });
    wall(W * 2, H, M.brickBack, 0, H / 2, -D, 0);
    wall(D * 2, H, M.brickSide, -W, H / 2, 0, Math.PI / 2);
    wall(D * 2, H, M.metalWall, W, H / 2, 0, -Math.PI / 2);
    // front wall with the opening for the roller door (x 5.5 .. 16.5)
    const front = (x0, x1, y0, y1) => wall(x1 - x0, y1 - y0, M.brickFront, (x0 + x1) / 2, (y0 + y1) / 2, D, Math.PI);
    front(-W, 5.5, 0, H); front(16.5, W, 0, H); front(5.5, 16.5, 5.6, H);
    this.mesh(new THREE.PlaneGeometry(W * 2, D * 2), M.ceiling, 0, H, 0, { rx: Math.PI / 2, cast: false });
    // skirting, steel beams and ducts
    const p = this.paint, m = this.metal;
    p.aabb(-W, 0, -D, W, 0.28, -D + 0.08, '#1d1b22');
    p.aabb(-W, 0, -D, -W + 0.08, 0.28, D, '#1d1b22');
    for (let x = -W + 3; x < W; x += 6) {
      m.aabb(x - 0.18, H - 0.7, -D, x + 0.18, H - 0.62, D, '#2a2d36');
      m.aabb(x - 0.05, H - 0.62, -D, x + 0.05, H - 0.1, D, '#2a2d36');
      m.aabb(x - 0.18, H - 0.1, -D, x + 0.18, H, D, '#2a2d36');
    }
    const duct = new THREE.CylinderGeometry(0.42, 0.42, W * 2, 18, 1, true);
    duct.rotateZ(Math.PI / 2);
    this.mesh(duct, new THREE.MeshStandardMaterial({ color: '#9aa3ad', metalness: 0.9, roughness: 0.35, side: THREE.DoubleSide }), 0, H - 1.0, -D + 1.1);
    // painted lines: van bay, walkway, hazard stripes at the roller door
    const vx = LOBBY.van.x, vz = LOBBY.van.z;
    p.aabb(vx - 2.9, 0.004, vz - 4.9, vx - 2.75, 0.012, vz + 5.4, PAINT);
    p.aabb(vx + 2.75, 0.004, vz - 4.9, vx + 2.9, 0.012, vz + 5.4, PAINT);
    p.aabb(vx - 2.9, 0.004, vz - 5.05, vx + 2.9, 0.012, vz - 4.9, PAINT);
    for (let k = 0; k < 12; k++) {
      const x = 5.5 + k * (11 / 12);
      p.box(x + 0.23, 0.008, D - 0.5, 0.46, 0.012, 0.9, k % 2 ? '#22272c' : PAINT);
    }
    for (let z = -9; z < 11; z += 2.6) p.box(-4.5, 0.007, z, 0.16, 0.012, 1.4, '#e9e2d6');
    // the M.A.B. emblem where everybody spawns
    this.mesh(new THREE.CircleGeometry(3.3, 64), M.logo, -1.5, 0.012, 6.5, { rx: -Math.PI / 2, cast: false });
    // roller door (rises when the van leaves)
    this.shutter = new THREE.Group();
    const sh = new Batcher();
    for (let y = 0.15; y < 5.6; y += 0.3) sh.box(0, y, 0, 11, 0.27, 0.12, (y * 10 | 0) % 6 < 3 ? '#8b939e' : '#7c848f');
    sh.box(0, 5.45, 0.1, 11.2, 0.3, 0.3, '#3b3f47');
    this.shutter.add(sh.build(this.mats.metal, { cast: false }));
    this.shutter.position.set(11, 0, D - 0.15);
    this.root.add(this.shutter);
    // door frame with hazard stripes
    for (const side of [-1, 1]) {
      for (let y = 0; y < 5.6; y += 0.6) p.box(11 + side * 5.65, y + 0.3, D - 0.2, 0.3, 0.6, 0.3, (y / 0.6) % 2 < 1 ? PAINT : '#22272c');
    }
  }

  /**
   * Outside the roller door: the yard, a street and the town across it in the morning light, under an open sky.
   * The van drives out into it, so it never disappears into a black hole. Always built (it sits behind the
   * closed shutter), so its shaders are ready long before the van leaves.
   */
  buildYard() {
    const b = new Batcher();
    const rnd = rand(7);
    const Z = D; // outer face of the front wall
    // asphalt everywhere, a concrete apron in front of the door, the road, the far pavement with its kerb
    b.tag(SURF.asphalt).aabb(-60, -0.06, Z, 80, -0.02, Z + 70, '#4b4c4f');
    b.tag(SURF.concrete).aabb(3.5, -0.03, Z, 18.5, -0.005, Z + 9, '#8e8a83');
    b.tag(SURF.paint);
    for (let x = -56; x < 78; x += 6) b.aabb(x, -0.02, Z + 21.9, x + 3, -0.012, Z + 22.1, '#dcd8cc');
    b.aabb(-60, -0.02, Z + 15.6, 80, -0.012, Z + 15.75, '#dcd8cc');
    b.aabb(-60, -0.02, Z + 28.25, 80, -0.012, Z + 28.4, '#dcd8cc');
    b.tag(SURF.stone).aabb(-60, -0.02, Z + 29, 80, 0.16, Z + 29.3, '#9a958c');
    b.tag(SURF.paving).aabb(-60, -0.02, Z + 29.3, 80, 0.14, Z + 34, '#a39e95');
    // buildings across the street: plaster and brick, rows of windows, a shop front on the ground floor
    const walls = [['#cfc3ad', SURF.plaster], ['#a4543f', SURF.brick], ['#dcd3c1', SURF.plaster], ['#b7a58a', SURF.plaster], ['#8f4b3a', SURF.brick], ['#c9c4bb', SURF.concrete]];
    for (let x = -52; x < 74;) {
      const w = 9 + rnd() * 8, h = 9 + Math.floor(rnd() * 5) * 3.2, d = 12;
      const [col, surf] = walls[Math.floor(rnd() * walls.length)];
      const z0 = Z + 34;
      b.tag(surf).aabb(x, 0, z0, x + w - 0.3, h, z0 + d, col);
      b.tag(SURF.stone).aabb(x - 0.1, h, z0 - 0.15, x + w - 0.2, h + 0.4, z0 + d, '#8c867c');
      b.tag(0);
      const cols = Math.max(2, Math.floor((w - 1.2) / 2.4));
      const step = (w - 0.3) / cols;
      for (let fl = 1; 3.4 + fl * 3.2 < h; fl++) {
        for (let c = 0; c < cols; c++) {
          const cx = x + step * (c + 0.5), cy = 1.6 + fl * 3.2;
          b.aabb(cx - 0.62, cy - 0.85, z0 - 0.04, cx + 0.62, cy + 0.85, z0 + 0.05, '#e6e0d4');
          b.aabb(cx - 0.52, cy - 0.75, z0 - 0.07, cx + 0.52, cy + 0.75, z0 + 0.05, rnd() < 0.3 ? '#4a5866' : '#2c3640');
        }
      }
      // shop front and awning
      b.aabb(x + 0.6, 0.15, z0 - 0.06, x + w - 0.9, 2.9, z0 + 0.05, '#27313a');
      b.aabb(x + 0.4, 3.0, z0 - 1.1, x + w - 0.7, 3.12, z0, ['#7d2d2d', '#2f5d50', '#3b4a6b', '#6b5a3b'][Math.floor(rnd() * 4)]);
      x += w;
    }
    // street lamps along the far pavement and a few trees
    for (let x = -50; x < 76; x += 14) {
      b.aabb(x - 0.08, 0.1, Z + 30.2, x + 0.08, 6.2, Z + 30.36, '#2e3236');
      b.aabb(x - 0.08, 6.1, Z + 29.2, x + 0.08, 6.25, Z + 30.36, '#2e3236');
      b.aabb(x - 0.22, 5.95, Z + 29.05, x + 0.22, 6.12, Z + 29.6, '#e8e2cf');
    }
    this.root.add(b.build(FACADE, { cast: false }));
    // the sky: a morning gradient with soft clouds and the town fading into the haze on the horizon
    const [c, g] = canvas(1024, 512);
    const grad = g.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#6f9fd2'); grad.addColorStop(0.55, '#a9c6e0'); grad.addColorStop(0.82, '#e9dcc6'); grad.addColorStop(1, '#f1d6b0');
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 512);
    const cr = rand(11);
    for (let i = 0; i < 26; i++) {
      const x = cr() * 1024, y = 60 + cr() * 220, r = 30 + cr() * 70;
      const cg = g.createRadialGradient(x, y, 0, x, y, r);
      cg.addColorStop(0, 'rgba(255,255,255,0.55)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = cg; g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.5, 0, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = 'rgba(150,165,180,0.55)';
    for (let x = 0; x < 1024;) { const w = 14 + cr() * 40, h = 18 + cr() * 60; g.fillRect(x, 512 - 70 - h, w, h + 70); x += w + cr() * 6; }
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(700, 260), new THREE.MeshBasicMaterial({ map: tex(c), fog: false, toneMapped: false }));
    sky.position.set(10, 92, Z + 160);
    sky.rotation.y = Math.PI;
    this.root.add(sky);
    // daylight on the yard, only while the shutter is up (the light stays in the scene; off means 0)
    this.yardLight = new THREE.PointLight('#fff1dc', 0, 60, 1);
    this.yardLight.position.set(11, 14, Z + 20);
    this.root.add(this.yardLight);
  }

  buildLights() {
    // warm pendant lamps: the ones with a real light are the key fixtures, the others just glow
    const spots = [[-11, -7.6, true], [-14.6, -1.5, false], [-3, 4.8, true], [4.2, 4.8, true], [11.5, -1.5, true], [-14.6, 5.2, false], [14.5, -8.5, false], [3, -9.5, false]];
    const shade = new THREE.ConeGeometry(0.62, 0.55, 24, 1, true);
    const shadeMat = new THREE.MeshStandardMaterial({ color: '#1f2a24', metalness: 0.6, roughness: 0.35, side: THREE.DoubleSide });
    const bulbGeo = new THREE.SphereGeometry(0.17, 14, 10);
    const cord = new THREE.CylinderGeometry(0.015, 0.015, 1, 6);
    this.lights = [];
    for (const [x, z, real] of spots) {
      const y = 5.2;
      this.mesh(cord, this.mats.metal, x, (y + H) / 2, z, { cast: false }).scale.y = H - y;
      this.mesh(shade, shadeMat, x, y + 0.2, z, { cast: false });
      this.mesh(bulbGeo, this.mats.bulb, x, y, z, { cast: false });
      if (real) {
        const l = new THREE.PointLight('#ffc98a', 15, 20, 1.35);
        l.position.set(x, y - 0.25, z);
        this.root.add(l);
        this.lights.push(l);
      }
    }
    // a cool fill from the LED wall and a soft light inside the van
    const fill = new THREE.PointLight('#8fb4ff', 7, 16, 1.5);
    fill.position.set(LOBBY.board.x, 3.5, LOBBY.board.z + 3);
    this.root.add(fill);
    const [vx, vy, vz] = vanToWorld(0, 2.2, -0.8);
    this.vanLight = new THREE.PointLight('#fff0d0', 1.6, 5, 1.8);
    this.vanLight.position.set(vx, vy, vz);
    this.root.add(this.vanLight);
    // environment reflections for the polished floor, metal and the mirror
    this.envReady = false;
  }

  /** Reflections need the renderer: the app calls this once. */
  initEnvironment(renderer, scene) {
    if (this.envReady) return;
    this.envReady = true;
    // the engine picks the environment map for each preset (a studio room in here)
    this.envMap = scene.environment;
  }

  // ------------------------------------------------------------------ LED wall with the room code
  buildBoard() {
    this.boardCanvas = document.createElement('canvas');
    this.boardCanvas.width = 1280; this.boardCanvas.height = 600;
    this.boardTex = new THREE.CanvasTexture(this.boardCanvas);
    this.boardTex.colorSpace = THREE.SRGBColorSpace;
    this.boardTex.anisotropy = 8;
    const bx = LOBBY.board.x, bz = LOBBY.board.z;
    this.mesh(new RoundedBoxGeometry(11.8, 5.9, 0.3, 3, 0.12), new THREE.MeshStandardMaterial({ color: '#111116', metalness: 0.4, roughness: 0.4 }), bx, 3.9, bz + 0.1);
    const scr = this.mesh(new THREE.PlaneGeometry(11.2, 5.25), new THREE.MeshBasicMaterial({ map: this.boardTex, toneMapped: false }), bx, 3.9, bz + 0.27, { cast: false });
    scr.material.color.setScalar(1.05);
    this.updateBoard({});
  }

  /** info: { code, online, players: [{name, bot, host, inVan, eliminated}], day, countdown } */
  updateBoard(info) {
    const key = JSON.stringify(info);
    if (key === this.boardKey) return;
    this.boardKey = key;
    const g = this.boardCanvas.getContext('2d');
    const Wd = 1280, Hd = 600;
    const grd = g.createLinearGradient(0, 0, 0, Hd);
    grd.addColorStop(0, '#161a1f'); grd.addColorStop(1, '#1e2329');
    g.fillStyle = grd; g.fillRect(0, 0, Wd, Hd);
    // faint scanlines like a real LED panel
    g.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 0; y < Hd; y += 6) g.fillRect(0, y, Wd, 2);
    g.textBaseline = 'top'; g.textAlign = 'left';
    g.fillStyle = '#f2f3f0'; g.font = `600 80px ${FONT}`; g.fillText('Make a Business', 48, 28);
    g.fillStyle = '#9aa3ab'; g.font = `500 42px ${FONT}`; g.fillText(t('hud.day', { d: info.day || 1 }), 50, 124);
    // room code, on a blue enamel plate like the street signs
    g.fillStyle = '#24548c'; roundRect(g, 790, 30, 450, 170, 12); g.fill();
    g.strokeStyle = 'rgba(246,247,243,0.9)'; g.lineWidth = 4; roundRect(g, 800, 40, 430, 150, 7); g.stroke();
    g.textAlign = 'center';
    g.fillStyle = '#cfe0f2'; g.font = `500 34px ${FONT}`; g.fillText(t('lobby.code'), 1015, 52);
    g.fillStyle = info.online ? '#ffffff' : '#a9bdd3';
    g.font = `600 ${info.code ? 90 : 52}px ${FONT}`;
    if (info.code) g.letterSpacing = '8px';
    g.fillText(info.code || t('lobby.offline'), info.code ? 1019 : 1015, info.code ? 90 : 108);
    g.letterSpacing = '0px';
    // players: green when in the van
    g.textAlign = 'left';
    const list = info.players || [];
    g.font = `600 36px ${FONT}`;
    list.slice(0, 10).forEach((p, i) => {
      const col = i < 5 ? 0 : 1, row = i % 5;
      const x = 48 + col * 600, y = 232 + row * 68;
      g.fillStyle = p.inVan ? 'rgba(47,138,87,0.38)' : 'rgba(255,255,255,0.06)';
      roundRect(g, x, y, 570, 56, 8); g.fill();
      if (p.inVan) { g.strokeStyle = '#4fae7a'; g.lineWidth = 2; roundRect(g, x, y, 570, 56, 8); g.stroke(); }
      const ic = iconImage(p.bot ? 'bot' : p.host ? 'crown' : 'user', 64);
      if (ic.complete && ic.naturalWidth) g.drawImage(ic, x + 12, y + 8, 40, 40);
      g.fillStyle = p.eliminated ? '#ff8f84' : '#f2f3f0';
      g.fillText(p.name, x + 64, y + 10);
      if (p.inVan) {
        const vi = iconImage('van', 64);
        if (vi.complete && vi.naturalWidth) g.drawImage(vi, x + 512, y + 8, 44, 40);
      }
    });
    if (info.countdown != null) {
      g.fillStyle = '#c03a30'; roundRect(g, 790, 210, 450, 60, 8); g.fill();
      g.fillStyle = '#ffffff'; g.font = `600 40px ${FONT}`; g.textAlign = 'center';
      g.fillText(t('lobby.countdown', { s: info.countdown }), 1015, 219);
    }
    this.boardTex.needsUpdate = true;
  }

  buildNeon() {
    const neon = new THREE.MeshBasicMaterial({ map: neonTexture(['M.A.B.', 'HEADQUARTERS'], ['#ffad5c', '#ffe3bd']), transparent: true, toneMapped: false, depthWrite: false });
    neon.color.setScalar(1.6);
    this.mesh(new THREE.PlaneGeometry(6.4, 2.4), neon, -11.2, 6.2, -D + 0.06, { cast: false });
    // a warm glow on the bricks under it
    const glowL = new THREE.PointLight('#ffb46b', 3, 7, 1.6);
    glowL.position.set(-11.2, 6.0, -D + 1);
    this.root.add(glowL);
  }

  // ------------------------------------------------------------------ lounge (back left)
  buildLounge() {
    const M = this.mats;
    const sofa = (x, z, ry, len) => {
      const g = new THREE.Group();
      const add = (geo, mat, px, py, pz) => { const mm = new THREE.Mesh(geo, mat); mm.position.set(px, py, pz); mm.castShadow = true; mm.receiveShadow = true; g.add(mm); };
      add(new RoundedBoxGeometry(len, 0.42, 1.15, 3, 0.12), M.leather, 0, 0.36, 0);
      add(new RoundedBoxGeometry(len, 0.85, 0.32, 3, 0.12), M.leather, 0, 0.75, -0.46);
      for (const s of [-1, 1]) add(new RoundedBoxGeometry(0.3, 0.68, 1.15, 3, 0.1), M.leather, s * (len / 2 - 0.15), 0.52, 0);
      const n = Math.max(2, Math.round(len / 1.3));
      for (let i = 0; i < n; i++) add(new RoundedBoxGeometry((len - 0.7) / n - 0.06, 0.18, 0.85, 3, 0.08), M.leather, -len / 2 + 0.35 + ((len - 0.7) / n) * (i + 0.5), 0.64, 0.08);
      g.position.set(x, 0, z); g.rotation.y = ry;
      this.root.add(g);
    };
    sofa(-11, -10.75, 0, 6);
    sofa(-14.75, -7.9, Math.PI / 2, 4);
    // rug, coffee table, floor lamp, plants
    this.mesh(new THREE.PlaneGeometry(7.6, 5.2), M.rug, -10.6, 0.01, -7.6, { rx: -Math.PI / 2, cast: false });
    this.mesh(new RoundedBoxGeometry(2.4, 0.12, 1.4, 2, 0.05), M.woodDark, -10.8, 0.52, -7.7);
    const mt = this.metal;
    for (const [dx, dz] of [[-1.05, -0.55], [1.05, -0.55], [-1.05, 0.55], [1.05, 0.55]]) mt.box(-10.8 + dx, 0.23, -7.7 + dz, 0.06, 0.46, 0.06, '#1b1b1f');
    const p = this.paint;
    p.box(-11.3, 0.62, -7.6, 0.5, 0.06, 0.36, '#ef476f');
    p.box(-10.2, 0.61, -7.9, 0.34, 0.04, 0.5, '#3a86ff');
    p.box(-10.2, 0.66, -7.85, 0.3, 0.04, 0.44, '#ffd23f');
    // floor lamp
    mt.box(-8.2, 0.05, -11.3, 0.5, 0.06, 0.5, '#1b1b1f');
    mt.box(-8.2, 1.0, -11.3, 0.05, 1.9, 0.05, '#1b1b1f');
    this.mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.5, 18, 1, true), new THREE.MeshStandardMaterial({ color: '#f4e3c3', emissive: '#ffcf8a', emissiveIntensity: 1.2, side: THREE.DoubleSide, roughness: 0.9 }), -8.2, 2.1, -11.3, { cast: false });
    this.plant(-16.9, -11.9, 1.25);
    this.plant(-5.2, -11.9, 1.0);
    this.plant(16.9, 11.9, 1.1);
    this.plant(-6.6, 11.8, 0.9);
  }

  plant(x, z, s = 1) {
    const g = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * s, 0.32 * s, 0.75 * s, 18), new THREE.MeshStandardMaterial({ color: '#d9d2c7', roughness: 0.7 }));
    pot.position.y = 0.375 * s; pot.castShadow = true; g.add(pot);
    const leafMat = new THREE.MeshStandardMaterial({ color: '#2f7d4f', roughness: 0.65, side: THREE.DoubleSide });
    const leafGeo = new THREE.SphereGeometry(0.5 * s, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    leafGeo.scale(1, 0.18, 0.42);
    const r = rand(Math.round(x * 13 + z * 7));
    for (let i = 0; i < 9; i++) {
      const lf = new THREE.Mesh(leafGeo, leafMat);
      const a = (i / 9) * Math.PI * 2 + r();
      lf.position.set(Math.cos(a) * 0.32 * s, (0.95 + r() * 0.7) * s, Math.sin(a) * 0.32 * s);
      lf.rotation.set(0.5 + r() * 0.4, -a + Math.PI / 2, 0);
      lf.castShadow = true;
      g.add(lf);
    }
    g.position.set(x, 0, z);
    this.root.add(g);
  }

  // ------------------------------------------------------------------ lockers, rack, mirror
  buildWardrobe() {
    const p = this.paint, mt = this.metal;
    const wx = LOBBY.wardrobe.x, wz = LOBBY.wardrobe.z;
    for (let i = 0; i < 5; i++) {
      const z = wz - 1.8 + i * 0.9;
      const col = i % 2 ? '#2f6fd1' : '#3a86ff';
      mt.box(-W + 0.35, 1.15, z, 0.7, 2.3, 0.86, col);
      for (let k = 0; k < 4; k++) p.box(-W + 0.71, 1.85 - k * 0.09, z, 0.02, 0.035, 0.5, '#1b2f5a');
      mt.box(-W + 0.73, 1.15, z + 0.32, 0.04, 0.25, 0.05, '#d9dee5');
      p.box(-W + 0.715, 0.55, z, 0.02, 0.14, 0.3, '#ffffff');
    }
    mt.box(-W + 0.35, 2.33, wz, 0.74, 0.06, 4.6, '#1f2533');
    // bench
    this.mesh(new RoundedBoxGeometry(0.55, 0.1, 3.2, 2, 0.04), this.mats.wood, wz + 1.6 > 0 ? -14.9 : -14.9, 0.45, wz);
    for (const dz of [-1.3, 1.3]) mt.box(-14.9, 0.2, wz + dz, 0.45, 0.4, 0.06, '#1b1b1f');
    // clothes rack with shirts
    const rx = -14.6, rz = 1.6;
    for (const dz of [-1.1, 1.1]) { mt.box(rx, 0.95, rz + dz, 0.05, 1.9, 0.05, '#d9dee5'); mt.box(rx, 0.02, rz + dz, 0.6, 0.04, 0.08, '#d9dee5'); }
    mt.box(rx, 1.88, rz, 0.05, 0.05, 2.3, '#d9dee5');
    ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#8338ec', '#f8f9fa'].forEach((c, i) => {
      this.soft.box(rx, 1.4, rz - 0.9 + i * 0.36, 0.55, 0.85, 0.08, c);
    });
    // full-length mirror: a real reflection of the room (and of you)
    const mx = LOBBY.mirror.x, mz = LOBBY.mirror.z;
    mt.box(mx, 1.45, mz, 0.1, 2.75, 1.75, '#c9a227');
    mt.box(mx + 0.02, 0.05, mz, 0.3, 0.1, 1.9, '#8a6d1a');
    this.mirror = new Reflector(new THREE.PlaneGeometry(1.55, 2.55), { textureWidth: 1024, textureHeight: 1024, color: 0x7a7f86, clipBias: 0.003, multisample: 2 });
    this.mirror.position.set(mx + 0.065, 1.45, mz);
    this.mirror.rotation.y = Math.PI / 2;
    this.root.add(this.mirror);
    // a faint sheen on the glass so it still reads as a mirror from the side
    this.mesh(new THREE.PlaneGeometry(1.55, 2.55), this.mats.mirror, mx + 0.07, 1.45, mz, { ry: Math.PI / 2, cast: false });
    this.wardrobeSign = this.wallSign(t('lobby.wardrobe'), 'hanger', '#ffd23f', -W + 0.06, 3.4, wz, Math.PI / 2);
  }

  wallSign(text, iconName, color, x, y, z, ry) {
    const mat = new THREE.MeshBasicMaterial({ map: signTexture(text, iconName, color), transparent: true, toneMapped: false });
    const m = this.mesh(new THREE.PlaneGeometry(3.2, 0.8), mat, x, y, z, { ry, cast: false });
    m.userData.sign = { text, iconName, color };
    return m;
  }

  // ------------------------------------------------------------------ gold-token vending machine
  buildShop() {
    const sx = LOBBY.shop.x, sz = LOBBY.shop.z;
    const body = this.mesh(new RoundedBoxGeometry(1.2, 2.5, 1.7, 3, 0.08), new THREE.MeshStandardMaterial({ color: '#c1121f', roughness: 0.35, metalness: 0.3 }), sx - 0.2, 1.25, sz);
    body.castShadow = true;
    // lit window with rows of goodies
    const [c, g] = canvas(256, 384);
    g.fillStyle = '#fff7e6'; g.fillRect(0, 0, 256, 384);
    const cols = ['#ffd23f', '#ef476f', '#3a86ff', '#2ec27e', '#ff9f1c', '#7b4dff'];
    for (let r = 0; r < 5; r++) {
      g.fillStyle = '#c9c2b6'; g.fillRect(0, 70 + r * 66, 256, 6);
      for (let k = 0; k < 4; k++) { g.fillStyle = cols[(r + k) % cols.length]; roundRect(g, 18 + k * 60, 24 + r * 66, 40, 46, 8); g.fill(); }
    }
    const win = new THREE.MeshBasicMaterial({ map: tex(c), toneMapped: false });
    win.color.setScalar(1.15);
    this.mesh(new THREE.PlaneGeometry(0.95, 1.5), win, sx + 0.41, 1.55, sz - 0.18, { ry: Math.PI / 2, cast: false });
    this.mesh(new THREE.PlaneGeometry(0.95, 1.5), this.mats.glass, sx + 0.42, 1.55, sz - 0.18, { ry: Math.PI / 2, cast: false });
    const p = this.paint, mt = this.metal;
    mt.box(sx + 0.42, 1.6, sz + 0.58, 0.04, 0.9, 0.32, '#2b2d38');
    p.box(sx + 0.45, 1.85, sz + 0.58, 0.03, 0.14, 0.2, '#39ff6a');
    mt.box(sx + 0.43, 0.45, sz - 0.1, 0.04, 0.32, 1.1, '#1b1b1f');
    const signM = new THREE.MeshBasicMaterial({ map: signTexture('GOLD', 'coin', '#ffd23f'), transparent: true, toneMapped: false });
    this.mesh(new THREE.PlaneGeometry(1.5, 0.38), signM, sx + 0.42, 2.72, sz, { ry: Math.PI / 2, cast: false });
    this.shopSign = this.wallSign(t('lobby.shop'), 'vending', '#ffd23f', -W + 0.06, 3.4, sz, Math.PI / 2);
  }

  // ------------------------------------------------------------------ workshop corner (right wall) and storage
  buildWorkshop() {
    const M = this.mats, mt = this.metal, p = this.paint;
    this.mesh(new THREE.PlaneGeometry(6, 2.2), M.peg, W - 0.05, 2.45, -8.5, { ry: -Math.PI / 2, cast: false });
    this.mesh(new RoundedBoxGeometry(1.2, 0.1, 6, 2, 0.03), M.wood, W - 0.65, 1.0, -8.5);
    for (const dz of [-2.8, 2.8]) { mt.box(W - 0.65, 0.48, -8.5 + dz, 1.0, 0.96, 0.08, '#2b2d38'); }
    mt.box(W - 0.65, 0.35, -8.5, 1.0, 0.05, 5.6, '#2b2d38');
    p.box(W - 0.7, 1.24, -10.2, 0.5, 0.38, 0.9, '#d62828');
    p.box(W - 0.7, 1.46, -10.2, 0.52, 0.06, 0.92, '#9d0208');
    mt.box(W - 0.6, 1.17, -6.6, 0.3, 0.24, 0.34, '#4a4e5a');
    // tyres and crates (collider: x 12.3..17.2, z 8.2..12.4)
    const tyre = new THREE.TorusGeometry(0.42, 0.2, 12, 24);
    tyre.rotateX(Math.PI / 2);
    const rubber = new THREE.MeshStandardMaterial({ color: '#1c1c1f', roughness: 0.85 });
    for (const [x, z, n] of [[13.1, 9.0, 4], [14.2, 9.1, 3], [13.6, 10.1, 2]]) for (let i = 0; i < n; i++) this.mesh(tyre, rubber, x, 0.2 + i * 0.4, z);
    for (const [x, z, s, rot] of [[15.6, 9.2, 1.3, 0.1], [16.4, 11.3, 1.4, -0.2], [15.1, 11.5, 1.1, 0.3], [15.6, 9.2 , 0, 0]]) {
      if (!s) continue;
      this.mesh(new RoundedBoxGeometry(s, s, s, 2, 0.04), M.wood, x, s / 2, z, { ry: rot });
    }
    this.mesh(new RoundedBoxGeometry(1.0, 1.0, 1.0, 2, 0.04), M.woodDark, 15.6, 1.8, 9.2, { ry: 0.5 });
    // oil drums (collider: x -17.6..-13.4, z 9.4..12.6)
    const drum = new THREE.CylinderGeometry(0.45, 0.45, 1.3, 20);
    const ring = new THREE.TorusGeometry(0.46, 0.035, 6, 20); ring.rotateX(Math.PI / 2);
    for (const [x, z, c] of [[-17, 10.1, '#1d6fb8'], [-15.9, 10.1, '#c1121f'], [-14.8, 10.1, '#1d6fb8'], [-16.45, 11.6, '#2a9d8f'], [-15.3, 11.7, '#c1121f']]) {
      const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.5 });
      this.mesh(drum, m, x, 0.65, z);
      for (const y of [0.35, 0.95]) this.mesh(ring, m, x, y, z, { cast: false });
    }
  }

  // ------------------------------------------------------------------ foam bats (take one with E, hit friends with the mouse)
  buildBatRack() {
    const mt = this.metal, p = this.paint;
    const bx = BAT_RACK.x, bz = BAT_RACK.z;
    // a low wooden stand with a crossbar and four slots
    this.mesh(new RoundedBoxGeometry(1.2, 0.12, 0.7, 2, 0.03), this.mats.woodDark, bx, 0.06, bz - 0.05);
    for (const dx of [-0.55, 0.55]) mt.box(bx + dx, 0.62, bz - 0.3, 0.06, 1.1, 0.06, '#2b2d38');
    mt.box(bx, 1.14, bz - 0.3, 1.2, 0.06, 0.08, '#2b2d38');
    const bat = batGeometry();
    const cols = ['#d9577c', '#3f9fd8', '#e3b93c', '#3fa86b'];
    const foam = cols.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }));
    cols.forEach((c, i) => {
      const m = this.mesh(bat, foam[i], bx - 0.42 + i * 0.28, 0.12, bz - 0.12, { cast: true });
      m.rotation.set(-0.22, 0.2 * (i - 1.5), 0.05 * (i - 1.5));
    });
    // a little sign: FOAM BATS (redrawn when the language changes)
    this.batSign = this.mesh(new THREE.PlaneGeometry(1.5, 0.375), new THREE.MeshBasicMaterial({ map: batSignTexture(), transparent: true, toneMapped: false }), bx, 1.75, -D + 0.07, { cast: false });
    void p;
  }

  // ------------------------------------------------------------------ the rest: arcade, posters, clock, cooler...
  buildDecor() {
    const M = this.mats, mt = this.metal, p = this.paint;
    // arcade cabinet (collider x 4.2..5.6, z -12.6..-11.4)
    p.box(4.9, 1.05, -12.0, 1.2, 2.1, 1.1, '#3a0ca3');
    p.box(4.9, 2.3, -11.95, 1.2, 0.4, 1.0, '#7209b7');
    const [ac, ag] = canvas(256, 200);
    ag.fillStyle = '#05010f'; ag.fillRect(0, 0, 256, 200);
    ag.fillStyle = '#39ff6a'; ag.font = `600 52px ${FONT}`; ag.textAlign = 'center'; ag.fillText('PLAY', 128, 80);
    ag.fillStyle = '#ff4fd8'; ag.fillRect(40, 120, 30, 30); ag.fillStyle = '#4cc9f0'; ag.fillRect(110, 140, 30, 30); ag.fillStyle = '#ffd23f'; ag.fillRect(180, 110, 30, 30);
    const scr = new THREE.MeshBasicMaterial({ map: tex(ac), toneMapped: false });
    scr.color.setScalar(1.3);
    this.mesh(new THREE.PlaneGeometry(0.95, 0.75), scr, 4.9, 1.6, -11.44, { rx: -0.15, cast: false });
    p.box(4.9, 1.08, -11.3, 1.1, 0.08, 0.5, '#1b1530');
    p.box(4.7, 1.18, -11.25, 0.06, 0.14, 0.06, '#ef476f');
    // posters
    const poster = (kind, x, y, z, ry) => {
      const mat = new THREE.MeshStandardMaterial({ map: posterTexture(kind), roughness: 0.6 });
      p.box(x - Math.sin(ry) * 0.02, y, z - Math.cos(ry) * 0.02, Math.abs(Math.cos(ry)) * 1.9 + 0.06, 2.6, Math.abs(Math.sin(ry)) * 1.9 + 0.06, '#2a2d31');
      this.mesh(new THREE.PlaneGeometry(1.8, 2.5), mat, x + Math.sin(ry) * 0.04, y, z + Math.cos(ry) * 0.04, { ry, cast: false });
    };
    poster('skyline', 7.6, 3.6, -D + 0.05, 0);
    poster('chart', 10.6, 3.6, -D + 0.05, 0);
    poster('map', W - 0.05, 3.6, 3.2, -Math.PI / 2);
    // wall clock
    const clk = this.mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.08, 32), new THREE.MeshStandardMaterial({ color: '#f8f5ef', roughness: 0.5 }), 3.3, 5.4, -D + 0.06, { rx: Math.PI / 2, cast: false });
    void clk;
    mt.box(3.3, 5.48, -D + 0.12, 0.04, 0.38, 0.02, '#1b1530');
    mt.box(3.42, 5.4, -D + 0.12, 0.28, 0.04, 0.02, '#1b1530');
    // water cooler, fire extinguisher, cones, bin
    p.box(-6.6, 0.55, -12.3, 0.55, 1.1, 0.55, '#e9ecef');
    this.mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 18), new THREE.MeshStandardMaterial({ color: '#6fb8ff', roughness: 0.1, transparent: true, opacity: 0.75 }), -6.6, 1.36, -12.3);
    this.mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.6, 14), new THREE.MeshStandardMaterial({ color: '#d00000', roughness: 0.3, metalness: 0.2 }), -W + 0.25, 1.1, 8.0);
    const cone = new THREE.ConeGeometry(0.26, 0.75, 16);
    const coneM = new THREE.MeshStandardMaterial({ color: '#ff7b00', roughness: 0.5 });
    for (const [x, z] of [[4.6, 11.8], [5.0, 10.9], [17.2, 6.4]]) { this.mesh(cone, coneM, x, 0.375, z); p.box(x, 0.02, z, 0.55, 0.04, 0.55, '#1b1530'); }
    p.box(-5.6, 0.4, 11.9, 0.5, 0.8, 0.5, '#495057');
  }

  // ------------------------------------------------------------------ the van, door open, driver at the wheel
  buildVan() {
    this.van = makeVan();
    this.van.position.set(LOBBY.van.x, 0, LOBBY.van.z);
    this.van.rotation.y = LOBBY.van.ry;
    this.van.scale.setScalar(LOBBY.van.s);
    this.root.add(this.van);
    this.vanStart = this.van.position.clone();
    this.doorOpen = 1;
    this.driver = new Character(DRIVER_APPEARANCE, { kind: 'driver', outline: true });
    this.driver.root.position.set(0.5, 0.52, 1.95);
    this.driver.root.scale.setScalar(1 / LOBBY.van.s);
    this.van.add(this.driver.root);
    this.vanSign = this.floorArrow();
  }

  /** A painted arrow on the floor pointing to the van door. */
  floorArrow() {
    const [c, g] = canvas(256, 512);
    g.fillStyle = 'rgba(255,210,63,0.9)';
    g.beginPath(); g.moveTo(128, 20); g.lineTo(236, 170); g.lineTo(168, 170); g.lineTo(168, 492); g.lineTo(88, 492); g.lineTo(88, 170); g.lineTo(20, 170); g.closePath(); g.fill();
    const mat = new THREE.MeshStandardMaterial({ map: tex(c), transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const [x, , z] = vanToWorld(-2.6, 0, 0.45);
    return this.mesh(new THREE.PlaneGeometry(1.1, 2.2), mat, x - 1.3, 0.013, z, { rx: -Math.PI / 2, rz: -Math.PI / 2, cast: false });
  }

  refreshLabels() {
    if (this.batSign) { this.batSign.material.map.dispose(); this.batSign.material.map = batSignTexture(); this.batSign.material.needsUpdate = true; }
    for (const [m, key] of [[this.wardrobeSign, 'lobby.wardrobe'], [this.shopSign, 'lobby.shop']]) {
      const s = m.userData.sign;
      m.material.map.dispose();
      m.material.map = signTexture(t(key), s.iconName, s.color);
      m.material.needsUpdate = true;
    }
    this.boardKey = null;
  }

  resetVan() {
    this.van.position.copy(this.vanStart);
    this.van.rotation.y = LOBBY.van.ry;
    this.shutter.position.y = 0;
    this.departT = 0;
    this.doorOpen = 1;
    this.driver.root.visible = true;
  }

  /** depart: 0..1 progress of the van leaving through the roller door. */
  update(dt, { depart = 0 } = {}) {
    this.time += dt;
    // the sliding door stays open until the van leaves
    const want = depart > 0 ? 0 : 1;
    this.doorOpen += (want - this.doorOpen) * Math.min(1, dt * 5);
    const door = this.van.userData.door;
    if (door) door.position.z = this.van.userData.doorZ - this.doorOpen * 1.55;
    this.yardLight.intensity = 16 * (this.shutter.position.y / 5.4);
    if (depart > 0) {
      this.shutter.position.y = Math.min(1, depart * 3) * 5.4;
      const k = Math.max(0, depart - 0.25) / 0.75;
      this.van.position.z = this.vanStart.z + k * k * 30;
      for (const w of this.van.userData.wheels) w.rotation.x += dt * 12 * k;
    }
    this.driver.update(dt, ANIM.sit);
    this.vanSign.material.opacity = 0.55 + Math.sin(this.time * 3) * 0.35;
    this.vanSign.visible = depart === 0;
  }
}
