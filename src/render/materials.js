// Shared cartoon (toon) materials. Cached by colour so hundreds of meshes share a handful of materials.
import * as THREE from 'three';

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
export function textTexture(lines, { w = 512, h = 128, bg = '#ffd23f', fg = '#1b1530', font = 'Lilita One, Arial Black, sans-serif', border = '#1b1530', radius = 26, size = null } = {}) {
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
    g.font = `${s}px ${font}`;
    while (g.measureText(line).width > w - 40 && s > 10) { s -= 2; g.font = `${s}px ${font}`; }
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
