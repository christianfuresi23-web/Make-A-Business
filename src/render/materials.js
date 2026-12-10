// Shared cartoon (toon) materials. Cached by colour so hundreds of meshes share a handful of materials.
import * as THREE from 'three';
import { iconImage } from '../ui/icons.js';

let maxAniso = 8;
/** Called by the engine with the GPU's limit so text stays sharp at grazing angles. */
export function setMaxAnisotropy(n) { maxAniso = Math.max(1, n || 1); }

let gradient = null;
export function gradientMap() {
  if (gradient) return gradient;
  const data = new Uint8Array([105, 175, 230, 255]);
  gradient = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.generateMipmaps = false;
  gradient.needsUpdate = true;
  return gradient;
}

const cache = new Map();
export function toon(color, opts = null) {
  const key = `${color}|${opts ? JSON.stringify(opts) : ''}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...(opts || {}) });
    cache.set(key, m);
  }
  return m;
}

const basicCache = new Map();
export function basic(color, opts = null) {
  const key = `${color}|${opts ? JSON.stringify(opts) : ''}`;
  let m = basicCache.get(key);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, ...(opts || {}) });
    basicCache.set(key, m);
  }
  return m;
}

export const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x1b1530, side: THREE.BackSide });
export const VERTEX_TOON = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradientMap() });

export function glow(color, intensity = 1.6) {
  return toon(color, { emissive: color, emissiveIntensity: intensity });
}

/** Text drawn on a canvas, used for shop signs and name tags. */
export function textTexture(lines, { w = 512, h = 128, bg = '#ffd23f', fg = '#1b1530', font = '"Archivo Variable", "Arial Black", sans-serif', border = '#1b1530', radius = 26, size = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    roundRect(g, 4, 4, w - 8, h - 8, radius);
    g.fill();
    if (border) { g.lineWidth = 8; g.strokeStyle = border; g.stroke(); }
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : [lines];
  const fs = size || Math.floor((h * 0.62) / arr.length);
  arr.forEach((line, i) => {
    let s = fs;
    g.font = `900 semi-condensed ${s}px ${font}`;
    while (g.measureText(line).width > w - 40 && s > 10) { s -= 2; g.font = `900 semi-condensed ${s}px ${font}`; }
    g.fillText(line, w / 2, (h / (arr.length + 1)) * (i + 1) + (arr.length === 1 ? 2 : 0));
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function luminance(hex) {
  const c = new THREE.Color(hex);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * A shop sign: a lit board with the business icon and two lines of text, drawn sharp (1536x256).
 * lines: [name, owner line]; bg: board colour; iconName: icon from ui/icons.js.
 */
export function signTexture(lines, { bg = '#a47148', fg = null, iconName = null, border = '#1b1530', trim = null } = {}) {
  const W = 1536, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  const text = fg || (luminance(bg) > 0.55 ? '#1b1530' : '#ffffff');
  const draw = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    // board with a dark rim, a soft top light and an inner bevel
    g.fillStyle = border; roundRect(g, 0, 0, W, H, 46); g.fill();
    const grd = g.createLinearGradient(0, 12, 0, H - 12);
    const base = new THREE.Color(bg);
    grd.addColorStop(0, `#${base.clone().lerp(new THREE.Color('#ffffff'), 0.22).getHexString()}`);
    grd.addColorStop(0.55, `#${base.getHexString()}`);
    grd.addColorStop(1, `#${base.clone().lerp(new THREE.Color('#000000'), 0.18).getHexString()}`);
    g.fillStyle = grd; roundRect(g, 12, 12, W - 24, H - 24, 36); g.fill();
    g.lineWidth = 6; g.strokeStyle = trim || 'rgba(255,255,255,0.35)'; roundRect(g, 24, 24, W - 48, H - 48, 28); g.stroke();
    // icon badge on the left
    let x0 = 60;
    if (iconName) {
      const img = iconImage(iconName, 256);
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(150, H / 2, 92, 0, Math.PI * 2); g.fill();
      g.lineWidth = 10; g.strokeStyle = border; g.stroke();
      if (img.complete && img.naturalWidth) g.drawImage(img, 150 - 66, H / 2 - 66, 132, 132);
      else img.addEventListener('load', () => { draw(); tex.needsUpdate = true; }, { once: true });
      x0 = 262;
    }
    const cx = (x0 + W - 60) / 2, maxW = W - 60 - x0 - 30;
    const [l1, l2] = lines;
    // main line: big letters with an outline and a drop shadow
    let fs = 118;
    g.font = `900 semi-condensed ${fs}px "Archivo Variable", "Arial Black", sans-serif`;
    while (g.measureText(l1).width > maxW && fs > 40) { fs -= 4; g.font = `900 semi-condensed ${fs}px "Archivo Variable", "Arial Black", sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const y1 = l2 ? H * 0.42 : H / 2 + 4;
    g.lineJoin = 'round';
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText(l1, cx + 5, y1 + 7);
    if (text === '#ffffff') { g.lineWidth = 14; g.strokeStyle = border; g.strokeText(l1, cx, y1); }
    g.fillStyle = text; g.fillText(l1, cx, y1);
    if (l2) {
      let f2 = 62;
      g.font = `700 ${f2}px "Archivo Variable", "Segoe UI", sans-serif`;
      while (g.measureText(l2).width > maxW && f2 > 22) { f2 -= 2; g.font = `700 ${f2}px "Archivo Variable", "Segoe UI", sans-serif`; }
      g.globalAlpha = 0.92;
      g.fillStyle = text; g.fillText(l2, cx, H * 0.77);
      g.globalAlpha = 1;
    }
  };
  draw();
  return tex;
}
