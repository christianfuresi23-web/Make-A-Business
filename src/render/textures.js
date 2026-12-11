// Procedural surface textures (canvas, generated once and cached) and boxes with world-space UVs, so the same
// texture runs seamlessly across walls and floors made of many boxes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const cache = new Map();
const once = (key, make) => cache.get(key) || (cache.set(key, make()), cache.get(key));

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function finish(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function rand(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

/** Grain and soft blotches over the whole canvas (concrete, plaster, asphalt). */
function grain(g, w, h, r, { blots = 120, dots = 6000, dark = 'rgba(30,28,26,0.16)', light = 'rgba(200,196,190,0.12)', size = 2 } = {}) {
  for (let i = 0; i < blots; i++) {
    const x = r() * w, y = r() * h, rad = 20 + r() * w * 0.15;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, r() < 0.5 ? 'rgba(40,36,34,0.09)' : 'rgba(160,154,148,0.09)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  for (let i = 0; i < dots; i++) {
    g.fillStyle = r() < 0.5 ? dark : light;
    g.fillRect(r() * w, r() * h, 1 + r() * size, 1 + r() * size);
  }
}

/** Polished concrete floor. One repeat = 4 m, saw cuts every 2 m. */
export function concreteTex(base = '#8f8c87') {
  return once(`concrete${base}`, () => {
    const [c, g] = canvas(1024, 1024);
    const r = rand(7);
    g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
    grain(g, 1024, 1024, r, { blots: 220, dots: 9000 });
    g.strokeStyle = 'rgba(25,22,20,0.45)'; g.lineWidth = 3;
    for (const k of [0, 512]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 1024); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(1024, k); g.stroke(); }
    g.strokeStyle = 'rgba(30,26,24,0.3)'; g.lineWidth = 1.2;
    for (let i = 0; i < 5; i++) {
      let x = r() * 1024, y = r() * 1024;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
    return finish(c);
  });
}

/** Painted cinder blocks (40 x 20 cm). One repeat = 2 m. Returns { map, bump }. */
export function blockWallTex(paint = '#d8d3c6') {
  return once(`block${paint}`, () => {
    const [c, g] = canvas(1024, 1024);
    const [b, gb] = canvas(512, 512);
    const r = rand(13);
    const base = new THREE.Color(paint);
    g.fillStyle = paint; g.fillRect(0, 0, 1024, 1024);
    gb.fillStyle = '#ffffff'; gb.fillRect(0, 0, 512, 512);
    const bw = 1024 / 5, bh = 1024 / 10, m = 7;
    for (let row = 0; row < 10; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = -1; col < 6; col++) {
        const x = col * bw + off, y = row * bh;
        const tone = (r() - 0.5) * 0.05;
        g.fillStyle = `#${base.clone().offsetHSL(0, 0, tone).getHexString()}`;
        g.fillRect(x + m / 2, y + m / 2, bw - m, bh - m);
        for (let k = 0; k < 26; k++) {
          g.fillStyle = r() < 0.6 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)';
          g.beginPath(); g.arc(x + r() * bw, y + r() * bh, 1 + r() * 3, 0, Math.PI * 2); g.fill();
        }
        // mortar joints are recessed in the bump map
        gb.fillStyle = '#5a5a5a';
        gb.fillRect((x / 2), y / 2, bw / 2, m / 4); gb.fillRect(x / 2, y / 2, m / 4, bh / 2);
      }
    }
    g.strokeStyle = `#${base.clone().multiplyScalar(0.8).getHexString()}`; g.lineWidth = m;
    for (let row = 0; row <= 10; row++) { g.beginPath(); g.moveTo(0, row * bh); g.lineTo(1024, row * bh); g.stroke(); }
    for (let row = 0; row < 10; row++) {
      const off = row % 2 ? bw / 2 : 0;
      for (let col = 0; col <= 5; col++) { g.beginPath(); g.moveTo(col * bw + off, row * bh); g.lineTo(col * bw + off, row * bh + bh); g.stroke(); }
    }
    return { map: finish(c), bump: finish(b, false) };
  });
}

/** Square ceramic tiles with grout. One repeat = 1.2 m (n x n tiles). Returns { map, bump }. */
export function tileTex(color = '#e3e8ea', grout = '#9ba3a6', n = 8) {
  return once(`tile${color}${grout}${n}`, () => {
    const [c, g] = canvas(512, 512);
    const [b, gb] = canvas(256, 256);
    const r = rand(21);
    const base = new THREE.Color(color);
    g.fillStyle = grout; g.fillRect(0, 0, 512, 512);
    gb.fillStyle = '#404040'; gb.fillRect(0, 0, 256, 256);
    const s = 512 / n, m = 4;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      g.fillStyle = `#${base.clone().offsetHSL(0, 0, (r() - 0.5) * 0.04).getHexString()}`;
      g.fillRect(i * s + m / 2, j * s + m / 2, s - m, s - m);
      const grd = g.createLinearGradient(i * s, j * s, i * s + s, j * s + s);
      grd.addColorStop(0, 'rgba(255,255,255,0.12)'); grd.addColorStop(1, 'rgba(0,0,0,0.04)');
      g.fillStyle = grd; g.fillRect(i * s + m / 2, j * s + m / 2, s - m, s - m);
      gb.fillStyle = '#ffffff'; gb.fillRect((i * s + m / 2) / 2, (j * s + m / 2) / 2, (s - m) / 2, (s - m) / 2);
    }
    return { map: finish(c), bump: finish(b, false) };
  });
}

/** Asphalt with grain and a few patches. One repeat = 6 m. */
export function asphaltTex(base = '#4a4a4c') {
  return once(`asphalt${base}`, () => {
    const [c, g] = canvas(1024, 1024);
    const r = rand(31);
    g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
    grain(g, 1024, 1024, r, { blots: 160, dots: 26000, dark: 'rgba(15,15,16,0.35)', light: 'rgba(150,150,150,0.25)', size: 2.5 });
    for (let i = 0; i < 4; i++) {
      g.fillStyle = 'rgba(25,25,27,0.35)';
      const x = r() * 900, y = r() * 900;
      g.fillRect(x, y, 80 + r() * 160, 60 + r() * 120);
    }
    return finish(c);
  });
}

/** Gym rubber flooring: dark with coloured flecks, joints every 1 m. One repeat = 2 m. */
export function rubberTex() {
  return once('rubber', () => {
    const [c, g] = canvas(512, 512);
    const r = rand(41);
    g.fillStyle = '#262629'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5000; i++) {
      const p = r();
      g.fillStyle = p < 0.06 ? '#3d6fb5' : p < 0.1 ? '#8a8f96' : 'rgba(0,0,0,0.35)';
      g.fillRect(r() * 512, r() * 512, 1.5 + r() * 2, 1.5 + r() * 2);
    }
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 2;
    for (const k of [0, 256]) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
    return finish(c);
  });
}

/** Institutional linoleum: speckled squares of two close tones. One repeat = 1.2 m. */
export function linoTex(a = '#b9b4a6', b2 = '#a7a294') {
  return once(`lino${a}${b2}`, () => {
    const [c, g] = canvas(512, 512);
    const r = rand(51);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? a : b2; g.fillRect(i * 128, j * 128, 128, 128); }
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(60,55,50,0.22)' : 'rgba(255,255,250,0.2)'; g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2); }
    g.strokeStyle = 'rgba(40,36,30,0.25)'; g.lineWidth = 1.5;
    for (let k = 0; k <= 512; k += 128) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 512); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(512, k); g.stroke(); }
    return finish(c);
  });
}

/** Suspended ceiling tiles in a metal grid (60 cm). One repeat = 2.4 m. */
export function ceilingTex() {
  return once('ceiling', () => {
    const [c, g] = canvas(512, 512);
    const r = rand(61);
    g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 7000; i++) { g.fillStyle = 'rgba(90,85,80,0.14)'; g.fillRect(r() * 512, r() * 512, 1.5, 1.5); }
    g.fillStyle = '#b9b7b0';
    for (let k = 0; k <= 512; k += 128) { g.fillRect(k - 3, 0, 6, 512); g.fillRect(0, k - 3, 512, 6); }
    return finish(c);
  });
}

/** Rough cast concrete (yard walls, plinths). One repeat = 3 m. */
export function castConcreteTex(base = '#a19d96') {
  return once(`cast${base}`, () => {
    const [c, g] = canvas(1024, 1024);
    const r = rand(71);
    g.fillStyle = base; g.fillRect(0, 0, 1024, 1024);
    grain(g, 1024, 1024, r, { blots: 260, dots: 16000, dark: 'rgba(40,38,35,0.2)', light: 'rgba(220,216,210,0.14)' });
    // formwork lines and tie holes
    g.strokeStyle = 'rgba(50,48,45,0.25)'; g.lineWidth = 2;
    for (const y of [0, 341, 682]) { g.beginPath(); g.moveTo(0, y); g.lineTo(1024, y); g.stroke(); }
    g.fillStyle = 'rgba(40,38,35,0.45)';
    for (const y of [170, 512, 853]) for (const x of [128, 384, 640, 896]) { g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill(); }
    // rain streaks
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(60,58,55,0.06)'; g.fillRect(r() * 1024, r() * 400, 4 + r() * 10, 200 + r() * 600); }
    return finish(c);
  });
}

/** Wooden floor boards (14 cm wide, staggered joints). One repeat = 2 m. Returns { map, bump }. */
export function woodFloorTex(base = '#a87a50') {
  return once(`wood${base}`, () => {
    const [c, g] = canvas(1024, 1024);
    const [b, gb] = canvas(512, 512);
    const r = rand(83);
    const col = new THREE.Color(base);
    gb.fillStyle = '#ffffff'; gb.fillRect(0, 0, 512, 512);
    const rows = 14, bh = 1024 / rows;
    for (let j = 0; j < rows; j++) {
      let x = -r() * 600;
      while (x < 1024) {
        const len = 380 + r() * 520;
        const tone = col.clone().offsetHSL((r() - 0.5) * 0.015, (r() - 0.5) * 0.08, (r() - 0.5) * 0.09);
        g.fillStyle = `#${tone.getHexString()}`;
        g.fillRect(x, j * bh, len, bh);
        // grain: long thin streaks along the board, a knot now and then
        for (let k = 0; k < 26; k++) {
          const y = j * bh + r() * bh;
          g.fillStyle = r() < 0.5 ? 'rgba(40,22,10,0.10)' : 'rgba(255,235,210,0.07)';
          g.fillRect(x, y, len, 0.8 + r() * 1.6);
        }
        if (r() < 0.25) {
          const kx = x + r() * len, ky = j * bh + bh * (0.3 + r() * 0.4);
          const grd = g.createRadialGradient(kx, ky, 0, kx, ky, 9);
          grd.addColorStop(0, 'rgba(50,28,12,0.45)'); grd.addColorStop(1, 'rgba(50,28,12,0)');
          g.fillStyle = grd; g.fillRect(kx - 10, ky - 10, 20, 20);
        }
        g.fillStyle = 'rgba(30,16,8,0.55)';
        g.fillRect(x, j * bh, 2, bh);
        gb.fillStyle = '#5a5a5a';
        gb.fillRect(x / 2, (j * bh) / 2, 1.5, bh / 2);
        x += len;
      }
      g.fillStyle = 'rgba(30,16,8,0.5)';
      g.fillRect(0, j * bh, 1024, 2);
      gb.fillStyle = '#4a4a4a';
      gb.fillRect(0, (j * bh) / 2, 512, 1.5);
    }
    return { map: finish(c), bump: finish(b, false) };
  });
}

/** Short-pile carpet. One repeat = 1.5 m. */
export function carpetTex(base = '#9a8c7c') {
  return once(`carpet${base}`, () => {
    const [c, g] = canvas(512, 512);
    const r = rand(91);
    g.fillStyle = base; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.08)';
      g.fillRect(r() * 512, r() * 512, 1, 1 + r() * 1.5);
    }
    return finish(c);
  });
}

/** Painted plaster: almost flat, a faint roller texture. One repeat = 2 m. */
export function plasterTex(paint = '#ece6dc') {
  return once(`plaster${paint}`, () => {
    const [c, g] = canvas(512, 512);
    const r = rand(97);
    g.fillStyle = paint; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 40; i++) {
      const x = r() * 512, y = r() * 512, rad = 30 + r() * 90;
      const grd = g.createRadialGradient(x, y, 0, x, y, rad);
      grd.addColorStop(0, r() < 0.5 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.03)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.04)'; g.fillRect(r() * 512, r() * 512, 1, 1); }
    return finish(c);
  });
}

/**
 * A box from min/max corners whose UVs are its world coordinates divided by `tile` (metres per texture
 * repeat): neighbouring boxes line up and nothing stretches.
 */
export function planarBox(x0, y0, z0, x1, y1, z1, tile = 1) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
    let u, v;
    if (ax > 0.5) { u = p.getZ(i); v = p.getY(i); } else if (ay > 0.5) { u = p.getX(i); v = p.getZ(i); } else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u / tile, v / tile);
  }
  return g;
}

/** Collects planar boxes per material and builds one mesh per material. */
export class SurfaceBatch {
  constructor() { this.groups = new Map(); }
  add(material, x0, y0, z0, x1, y1, z1, tile = 1) {
    if (x1 - x0 <= 1e-4 || y1 - y0 <= 1e-4 || z1 - z0 <= 1e-4) return;
    let l = this.groups.get(material);
    if (!l) { l = []; this.groups.set(material, l); }
    l.push(planarBox(x0, y0, z0, x1, y1, z1, tile));
  }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [mat, list] of this.groups) {
      const g = mergeGeometries(list);
      for (const x of list) x.dispose();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = cast; m.receiveShadow = receive;
      m.matrixAutoUpdate = false; m.updateMatrix();
      parent.add(m);
      out.push(m);
    }
    this.groups.clear();
    return out;
  }
}
