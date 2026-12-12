// Shared surface materials (physically based, lit by the sun, the sky and the environment map).
// Cached by colour so hundreds of meshes share a handful of materials. toon() keeps its old name: every
// prop and building asks it for "a plain painted surface of this colour".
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
export const SURFACE = { roughness: 0.82, metalness: 0 };
const PBR_KEYS = ['roughness', 'metalness', 'envMapIntensity', 'clearcoat'];
// high quality: every surface is physically based (sky reflections, specular light); lower settings use
// Lambert for matte surfaces, which looks close and costs a lot less
let pbrAll = true;
let curQuality = 'high';
/** The quality new materials are made for ('low', 'medium' or 'high'). */
export const materialQuality = () => curQuality;
export function setMaterialQuality(q) {
  if (q === curQuality) return;
  curQuality = q;
  const want = q === 'high';
  if (want !== pbrAll) {
    pbrAll = want;
    cache.clear();
    surfCache.clear();
    VERTEX_TOON = makeVertexMat();
  }
  FACADE = makeFacadeMat(q);
}
const surfCache = new Map();
/**
 * A plain surface of this colour that also carries a surface kind (SURF): once compactGroup merges a
 * building, these parts are drawn by the facade material with plaster, brick or stone on them.
 */
export function wallSurface(color, surf) {
  const key = `${color}|${surf}`;
  let m = surfCache.get(key);
  if (!m) {
    m = pbrAll ? new THREE.MeshStandardMaterial({ color, ...SURFACE }) : new THREE.MeshLambertMaterial({ color });
    m.userData.plain = true;
    m.userData.surf = surf;
    surfCache.set(key, m);
  }
  return m;
}
/**
 * A painted surface of this colour. Asking for roughness / metalness always gives a physically based
 * material (glass, metal, varnish).
 */
export function toon(color, opts = null) {
  const key = `${color}|${opts ? JSON.stringify(opts) : ''}`;
  let m = cache.get(key);
  if (!m) {
    const pbr = pbrAll || (opts && PBR_KEYS.some((k) => k in opts));
    m = pbr ? new THREE.MeshStandardMaterial({ color, ...SURFACE, ...(opts || {}) }) : new THREE.MeshLambertMaterial({ color, ...(opts || {}) });
    // a plain surface can be merged with others into one vertex-coloured mesh (see compactGroup)
    m.userData.plain = !opts;
    cache.set(key, m);
  }
  return m;
}
/** A physically based surface: surface(color, roughness, metalness). */
export function surface(color, roughness = SURFACE.roughness, metalness = 0, extra = null) {
  return toon(color, { roughness, metalness, ...(extra || {}) });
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
/** Vertex-coloured version of the plain surface (batched buildings, merged props and characters). */
function makeVertexMat() {
  return pbrAll ? new THREE.MeshStandardMaterial({ vertexColors: true, ...SURFACE }) : new THREE.MeshLambertMaterial({ vertexColors: true });
}
// eslint-disable-next-line import/no-mutable-exports
export let VERTEX_TOON = makeVertexMat();

/** Surface kinds drawn by the facade material on batched city geometry (Batcher.tag). */
export const SURF = { plain: 0, plaster: 1, brick: 2, tile: 3, concrete: 4, metal: 5, slate: 6, paving: 7, grass: 8, stone: 9, asphalt: 10, paint: 11 };

const FACADE_VARY = /* glsl */`
varying float vSurf;
varying vec3 vFacPos;
varying vec3 vFacNrm;
`;
// Patterns in world metres, so they line up across every batched box: plaster grain, brick courses,
// clay tiles and slates down the slope, concrete panels, ribbed sheet metal, paving slabs, grass, stone,
// asphalt and worn road paint. Each one also gives a height (fH, metres: recessed mortar and joints, tile
// steps, metal ribs, the grain of the asphalt) that bends the lighting, and a roughness change (fR).
// Everything fades to its average once its cells get smaller than a few pixels (no shimmer far away).
const FACADE_FRAG = /* glsl */`
float fH = 0.0;
float fR = 0.0;
float fHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(fHash(i), fHash(i + vec2(1.0, 0.0)), u.x), mix(fHash(i + vec2(0.0, 1.0)), fHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fFbm(vec2 p) { return 0.5 * fNoise(p) + 0.3 * fNoise(p * 2.13 + 7.1) + 0.2 * fNoise(p * 4.37 + 3.3); }
float fKeep(float fw) { return 1.0 - smoothstep(0.15, 0.5, fw); }
// 1 on the joints at whole values of t (half width w, in cells; fw = cells per pixel)
float fLine(float t, float w, float fw) {
  float d = abs(fract(t + 0.5) - 0.5);
  float m = 1.0 - smoothstep(w - fw * 0.5, w + fw * 0.5, d);
  return mix(m, 2.0 * w, 1.0 - fKeep(fw));
}
vec3 facade(vec3 c, vec3 p, vec3 n, float s) {
  bool isWall = abs(n.y) < 0.3, isFlat = n.y > 0.9;
  float u = abs(n.x) > abs(n.z) ? p.z : p.x;
  vec2 q = isFlat ? p.xz : vec2(u, p.y);
  // screen-space sizes, taken before any branch
  float dU = fwidth(u), dY = fwidth(p.y);
  vec2 dXZ = fwidth(p.xz);
  float dQ = isFlat ? max(dXZ.x, dXZ.y) : max(dU, dY);
  int k = int(s + 0.5);
  if (k == 0) return c;
  float big = fFbm(q * 0.35 + 11.0);
  // dirt and damp collect at the foot of walls, rain streaks run down from the top
  if (isWall) c *= mix(0.78, 1.0, smoothstep(0.1, 1.4, p.y)) * mix(1.0, 0.9 + 0.1 * fNoise(vec2(u * 2.3, p.y * 0.08)), 0.7);
  if (k == 1) {
    float g = fNoise(q * 11.0) * 0.6 + fNoise(q * 27.0) * 0.4;
    float kp = fKeep(dQ * 27.0);
    c *= (0.9 + 0.14 * big) * mix(1.0, 0.94 + 0.1 * g, kp);
    fH = 0.0016 * g * kp; fR = 0.06;
  } else if (k == 2) {
    if (!isWall) return c * (0.9 + 0.14 * big);
    float bv = p.y / 0.075, row = floor(bv);
    float bu = u / 0.235 + 0.5 * mod(row, 2.0);
    float id = fHash(vec2(floor(bu), row));
    float kp = fKeep(dY / 0.075);
    vec3 brick = c * mix(1.0, 0.8 + 0.34 * id, kp) * (0.9 + 0.14 * big);
    float mort = max(fLine(bv, 0.075, dY / 0.075), fLine(bu, 0.025, dU / 0.235));
    c = mix(brick, vec3(0.42, 0.4, 0.36) * (0.85 + 0.2 * big), mort * 0.85);
    fH = (0.0015 * id - 0.007 * mort) * kp; fR = 0.05;
  } else if (k == 3 || k == 6) {
    if (n.y < 0.3) return c;
    float sl = sqrt(max(1.0 - n.y * n.y, 0.04));
    float rowH = k == 3 ? 0.3 : 0.22, colW = k == 3 ? 0.21 : 0.3;
    float fv = dY / (sl * rowH);
    float tv = p.y / (sl * rowH), row = floor(tv);
    float tu = u / colW + (k == 6 ? 0.5 * mod(row, 2.0) : 0.0);
    float id = fHash(vec2(floor(tu), row));
    float shade = mix(0.55, 1.0, smoothstep(0.0, 0.3, fract(tv)));
    shade *= k == 3 ? 0.84 + 0.16 * cos(tu * 6.2832) : 1.0 - 0.5 * fLine(tu, 0.03, dU / colW);
    float kp = fKeep(max(fv, dU / colW));
    c *= mix(0.84, shade * (0.84 + 0.3 * id), kp) * (0.82 + 0.26 * big);
    fH = (0.014 * smoothstep(0.0, 0.25, fract(tv)) + (k == 3 ? 0.01 * cos(tu * 6.2832) : -0.004 * fLine(tu, 0.03, dU / colW))) * kp;
    fR = k == 3 ? -0.12 : -0.2;
  } else if (k == 4) {
    if (!isWall) {
      float kp = fKeep(dQ * 9.0), g = fNoise(q * 9.0);
      c *= (0.85 + 0.2 * big) * mix(1.0, 0.92 + 0.1 * g, kp); fH = 0.0015 * g * kp; return c;
    }
    float pu = u / 1.5, pv = p.y / 1.2;
    float id = fHash(floor(vec2(pu, pv)));
    float j = max(fLine(pu, 0.012, dU / 1.5), fLine(pv, 0.015, dY / 1.2));
    c *= (0.95 + 0.07 * id) * (0.88 + 0.16 * big) * (1.0 - 0.4 * j);
    fH = -0.01 * j * fKeep(dU / 0.03);
  } else if (k == 5) {
    float ru = u / 0.18;
    float kp = fKeep(dU / 0.18);
    float rib = 0.78 + 0.3 * (0.5 + 0.5 * cos(ru * 6.2832));
    c *= mix(0.93, rib, kp) * (0.86 + 0.2 * fNoise(vec2(u * 1.3, p.y * 0.1)));
    fH = 0.016 * (0.5 + 0.5 * cos(ru * 6.2832)) * kp; fR = -0.32;
  } else if (k == 7) {
    if (!isFlat) return c * (0.92 + 0.1 * big);
    float pu = p.x / 0.6, pv = p.z / 0.6;
    float id = fHash(floor(vec2(pu, pv)));
    float kp = fKeep(dQ / 0.6);
    float j = max(fLine(pu, 0.025, dXZ.x / 0.6), fLine(pv, 0.025, dXZ.y / 0.6));
    c *= mix(1.0, 0.93 + 0.12 * id, kp) * (0.86 + 0.2 * big) * (1.0 - 0.35 * j);
    fH = (0.002 * id - 0.006 * j) * kp;
  } else if (k == 8) {
    float g = fNoise(p.xz * 6.0), g2 = fNoise(p.xz * 23.0);
    float kp = fKeep(dQ * 6.0);
    c *= (0.72 + 0.42 * big) * mix(1.0, 0.86 + 0.24 * g * (0.7 + 0.6 * g2), kp);
    c = mix(c, c * vec3(1.2, 1.08, 0.6), 0.55 * smoothstep(0.55, 0.9, fNoise(p.xz * 0.15)));
    fH = 0.02 * g * kp * fKeep(dQ * 23.0); fR = 0.1;
  } else if (k == 9) {
    float bv = p.y / 0.35, row = floor(bv);
    float bu = u / 0.7 + 0.5 * mod(row, 2.0);
    float id = fHash(vec2(floor(bu), row));
    float kp = fKeep(dY / 0.35);
    float j = max(fLine(bv, 0.02, dY / 0.35), fLine(bu, 0.01, dU / 0.7));
    c *= mix(1.0, 0.88 + 0.2 * id, kp) * (0.88 + 0.18 * big) * (1.0 - 0.3 * j);
    fH = (0.004 * id - 0.012 * j) * kp;
  } else if (k == 10) {
    // asphalt: patches of newer and older tar, fine aggregate, a few darker repair squares and oil
    float g = fNoise(q * 31.0) * 0.6 + fNoise(q * 73.0) * 0.4;
    float kp = fKeep(dQ * 31.0);
    vec2 cell = floor(q / vec2(9.0, 5.0));
    float rep = step(0.86, fHash(cell + 3.7));
    vec2 f = fract(q / vec2(9.0, 5.0));
    float inRep = rep * step(0.15, f.x) * step(f.x, 0.75) * step(0.2, f.y) * step(f.y, 0.7);
    float oil = smoothstep(0.62, 0.8, fFbm(q * 0.9 + 4.0)) * 0.35;
    c *= (0.8 + 0.34 * big) * mix(1.0, 0.82 + 0.36 * g, kp) * (1.0 - 0.22 * inRep) * (1.0 - oil);
    fH = 0.003 * g * kp; fR = 0.06 - 0.25 * oil;
  } else if (k == 11) {
    // road paint, worn by tyres: patchy, the asphalt shows through
    float w = smoothstep(0.45, 0.85, fFbm(p.xz * 2.2 + 5.0)) * 0.65 + smoothstep(0.5, 0.9, fNoise(p.xz * 13.0)) * 0.25 * fKeep(dQ * 13.0);
    c = mix(c, vec3(0.06, 0.06, 0.065), w);
    fH = 0.0012 * (1.0 - w); fR = -0.18;
  }
  return c;
}
`;
// bends the normal by the slope of fH on screen (three's bump mapping, with the height in metres)
const FACADE_BUMP = /* glsl */`
{
  vec3 fdx = dFdx(-vViewPosition), fdy = dFdy(-vViewPosition);
  float fhx = dFdx(fH), fhy = dFdy(fH);
  vec3 fr1 = cross(fdy, normal), fr2 = cross(normal, fdx);
  float fdet = dot(fdx, fr1);
  vec3 fgrad = sign(fdet) * (fhx * fr1 + fhy * fr2);
  normal = normalize(abs(fdet) * normal - fgrad);
}
`;
/** Draws the surface kinds above on a vertex-coloured material (its geometry needs the `surf` attribute). */
export function patchFacade(m) {
  const std = !!m.isMeshStandardMaterial;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float surf;\n${FACADE_VARY}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;\nvFacPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvFacNrm = normalize(mat3(modelMatrix) * objectNormal);');
    let f = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FACADE_VARY}${FACADE_FRAG}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = facade(diffuseColor.rgb, vFacPos, normalize(vFacNrm), vSurf);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${FACADE_BUMP}`);
    if (std) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + fR, 0.05, 1.0);');
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `facade${std ? 's' : 'l'}`;
  return m;
}
/** The batched city material: the plain vertex-coloured surface plus the patterns above (not on low quality). */
function makeFacadeMat(q = 'high') {
  const m = makeVertexMat();
  return q === 'low' ? m : patchFacade(m);
}
// eslint-disable-next-line import/no-mutable-exports
export let FACADE = makeFacadeMat();

/**
 * Lit windows at night: the window batch tags every pane with a seed (Batcher.tag); about a third stay
 * dark, the others glow at different strengths, a few with the colder light of a screen.
 */
export function patchLitWindows(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float surf;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeed = surf;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSeed;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float wl = vSeed < 0.5 ? 0.5 : fract(vSeed * 0.618034 + 0.13);
      totalEmissiveRadiance *= step(0.32, wl) * (0.5 + 0.7 * fract(vSeed * 0.371));
      totalEmissiveRadiance *= mix(vec3(1.0), vec3(0.62, 0.82, 1.25), step(0.9, wl));`);
  };
  m.customProgramCacheKey = () => 'litwindows';
  return m;
}

export function glow(color, intensity = 1.6) {
  return toon(color, { emissive: color, emissiveIntensity: intensity });
}

/** Text drawn on a canvas, used for shop signs and name tags. */
export function textTexture(lines, { w = 512, h = 128, bg = '#e0a32b', fg = '#1b1f23', font = '"Barlow Condensed", "Arial Narrow", sans-serif', border = '#1b1f23', radius = 12, size = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    roundRect(g, 4, 4, w - 8, h - 8, radius);
    g.fill();
    if (border) { g.lineWidth = 4; g.strokeStyle = border; g.stroke(); }
  }
  g.fillStyle = fg;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : [lines];
  const fs = size || Math.floor((h * 0.62) / arr.length);
  arr.forEach((line, i) => {
    let s = fs;
    g.font = `600 ${s}px ${font}`;
    while (g.measureText(line).width > w - 40 && s > 10) { s -= 2; g.font = `600 ${s}px ${font}`; }
    g.fillText(line, w / 2, (h / (arr.length + 1)) * (i + 1) + (arr.length === 1 ? 2 : 0));
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * A plain sign plate (room names, exit signs, labels): flat colour, clean type, no outline or drop shadow.
 * lines: string or [main, small]; arrow: 'left' | 'right' adds an arrow on that side.
 */
export function plateTexture(lines, { w = 512, h = 128, bg = '#1f3b5a', fg = '#ffffff', weight = 700, size = null, radius = 10, arrow = null, rule = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; roundRect(g, 0, 0, w, h, radius); g.fill(); }
  if (rule) { g.strokeStyle = fg; g.globalAlpha = 0.5; g.lineWidth = Math.max(2, h * 0.025); roundRect(g, h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14, Math.max(2, radius - 4)); g.stroke(); g.globalAlpha = 1; }
  const arr = Array.isArray(lines) ? lines : [lines];
  g.fillStyle = fg;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  let x0 = h * 0.35, x1 = w - h * 0.35;
  if (arrow) {
    const ax = arrow === 'left' ? h * 0.5 : w - h * 0.5, s = h * 0.22, dir = arrow === 'left' ? -1 : 1;
    g.beginPath(); g.moveTo(ax + dir * s, h / 2); g.lineTo(ax - dir * s * 0.2, h / 2 - s); g.lineTo(ax - dir * s * 0.2, h / 2 + s); g.closePath(); g.fill();
    g.fillRect(ax - dir * s * 1.2 - (dir < 0 ? 0 : 0), h / 2 - s * 0.28, dir * s, s * 0.56);
    if (arrow === 'left') x0 = h; else x1 = w - h;
  }
  const cx = (x0 + x1) / 2, maxW = x1 - x0;
  const main = size || Math.floor(h * (arr.length > 1 ? 0.42 : 0.56));
  arr.forEach((line, i) => {
    let fs = i === 0 ? main : Math.floor(main * 0.5);
    // Barlow is drawn from road signage: condensed for the name, regular width for the small line
    const font = (px) => (i === 0 ? `${weight >= 700 ? 600 : 500} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif` : `500 ${px}px Barlow, "Segoe UI", sans-serif`);
    g.font = font(fs);
    while (g.measureText(line).width > maxW && fs > 8) { fs -= 2; g.font = font(fs); }
    const y = arr.length === 1 ? h / 2 + fs * 0.04 : i === 0 ? h * 0.4 : h * 0.76;
    g.globalAlpha = i === 0 ? 1 : 0.85;
    g.fillText(line, cx, y);
  });
  g.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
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
 * A shop sign: a painted fascia board with the business mark and two lines of text, drawn sharp (1536x256).
 * lines: [name, owner line]; bg: board colour; iconName: icon from ui/icons.js; trim: colour of the inset rule.
 */
export function signTexture(lines, { bg = '#8c5a33', fg = null, iconName = null, border = '#1b1f23', trim = null } = {}) {
  const W = 1536, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  const light = luminance(bg) > 0.55;
  const text = fg || (light ? '#1b1f23' : '#f7f4ec');
  const draw = () => {
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    // a thin dark edge, the painted face (a touch lighter at the top), a fine inset rule
    g.fillStyle = border; roundRect(g, 0, 0, W, H, 16); g.fill();
    const base = new THREE.Color(bg);
    const grd = g.createLinearGradient(0, 8, 0, H - 8);
    grd.addColorStop(0, `#${base.clone().lerp(new THREE.Color('#ffffff'), 0.07).getHexString()}`);
    grd.addColorStop(1, `#${base.clone().lerp(new THREE.Color('#000000'), 0.12).getHexString()}`);
    g.fillStyle = grd; roundRect(g, 8, 8, W - 16, H - 16, 11); g.fill();
    g.lineWidth = 4; g.strokeStyle = trim || text; g.globalAlpha = trim ? 0.9 : 0.4;
    roundRect(g, 24, 24, W - 48, H - 48, 6); g.stroke(); g.globalAlpha = 1;
    // the business mark on a cream disc
    let x0 = 64;
    if (iconName) {
      const img = iconImage(iconName, 256);
      g.fillStyle = light ? 'rgba(255,255,255,0.75)' : '#f4f1ea'; g.beginPath(); g.arc(150, H / 2, 80, 0, Math.PI * 2); g.fill();
      if (img.complete && img.naturalWidth) g.drawImage(img, 150 - 58, H / 2 - 58, 116, 116);
      else img.addEventListener('load', () => { draw(); tex.needsUpdate = true; }, { once: true });
      x0 = 256;
    }
    const cx = (x0 + W - 64) / 2, maxW = W - 64 - x0 - 30;
    const [l1, l2] = lines;
    // main line: raised letters, a soft shadow under them, no outline
    let fs = 150;
    const big = (px) => `600 ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    g.letterSpacing = '4px';
    g.font = big(fs);
    while (g.measureText(l1).width > maxW && fs > 40) { fs -= 4; g.font = big(fs); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const y1 = l2 ? H * 0.42 : H / 2 + 4;
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowOffsetY = 4; g.shadowBlur = 6;
    g.fillStyle = text; g.fillText(l1, cx + 2, y1);
    g.shadowColor = 'transparent'; g.shadowOffsetY = 0; g.shadowBlur = 0;
    g.letterSpacing = '0px';
    if (l2) {
      let f2 = 58;
      const small = (px) => `500 ${px}px Barlow, "Segoe UI", sans-serif`;
      g.font = small(f2);
      while (g.measureText(l2).width > maxW && f2 > 22) { f2 -= 2; g.font = small(f2); }
      g.globalAlpha = 0.86;
      g.fillStyle = text; g.fillText(l2, cx, H * 0.79);
      g.globalAlpha = 1;
    }
  };
  draw();
  return tex;
}
