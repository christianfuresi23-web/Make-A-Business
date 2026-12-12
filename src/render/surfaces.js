// Surface detail for people and cars, in the spirit of the facade shader (materials.js): procedural patterns
// in the model's own metres, a height that bends the light (bump from screen-space derivatives) and a
// roughness change. Everything fades to its average once its cells get smaller than a pixel or two.
//
// People: every vertex carries a surface kind (attribute `cloth`, see CLOTH) and the pattern follows the
// bind pose, so the weave of a pair of jeans moves with the leg instead of swimming over it.
// Cars: panel gaps (doors, bonnet, boot) drawn on the paint, road grime low on the body, tread and sidewall
// on the tyres.
import * as THREE from 'three';
import { materialQuality } from './materials.js';

// on the lowest setting the detail costs more than it shows: those programs stay as three builds them
const skip = () => materialQuality() === 'low';

export const CLOTH = {
  plain: 0, skin: 1, hair: 2, jersey: 3, denim: 4, twill: 5, wool: 6, fleece: 7, leather: 8, rubber: 9, nylon: 10,
  knit: 11, eye: 12, curly: 13, gloss: 14,
};

const NOISE = /* glsl */`
float sHash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float sNoise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash3(i), sHash3(i + vec3(1.0, 0.0, 0.0)), u.x), mix(sHash3(i + vec3(0.0, 1.0, 0.0)), sHash3(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
             mix(mix(sHash3(i + vec3(0.0, 0.0, 1.0)), sHash3(i + vec3(1.0, 0.0, 1.0)), u.x), mix(sHash3(i + vec3(0.0, 1.0, 1.0)), sHash3(i + vec3(1.0, 1.0, 1.0)), u.x), u.y), u.z);
}
// 1 while a pattern of this many cells per pixel still reads, 0 once it would only shimmer
float sKeep(float cellsPerPixel) { return 1.0 - smoothstep(0.25, 0.7, cellsPerPixel); }
// a pattern noise that fades to its mean (0.5) as it gets too fine for the pixel
float sFine(vec3 p, float freq, float px) { return mix(0.5, sNoise3(p * freq), sKeep(px * freq)); }
`;

// bends the shading normal by the height sH (metres), like a bump map, using screen-space derivatives
const BUMP = /* glsl */`
{
  vec3 sdx = dFdx(-vViewPosition), sdy = dFdy(-vViewPosition);
  float shx = dFdx(sH), shy = dFdy(sH);
  vec3 sr1 = cross(sdy, normal), sr2 = cross(normal, sdx);
  float sdet = dot(sdx, sr1);
  vec3 sgrad = sign(sdet) * (shx * sr1 + shy * sr2);
  normal = normalize(abs(sdet) * normal - sgrad);
}
`;

const CLOTH_FRAG = /* glsl */`
flat varying float vCloth;
varying vec3 vClP;
varying vec3 vClN;
float sH = 0.0;
float sR = 0.0;
${NOISE}
vec3 clothShade(vec3 c, vec3 p, vec3 n, float kf, float px, float u) {
  int k = int(kf + 0.5);
  if (k == 0) return c;
  float big = sNoise3(p * 7.0);
  if (k == 1) {
    // skin: blotches a few centimetres across, a little redder here and there; matte with a soft sheen
    float m = sNoise3(p * 26.0), r = sNoise3(p * 11.0 + 3.7);
    c *= 0.965 + 0.07 * m;
    c.r *= 0.985 + 0.05 * r;
    sH = 0.00006 * sFine(p, 700.0, px);
    sR = -0.17 + 0.08 * m;
  } else if (k == 2 || k == 13) {
    float s;
    if (k == 2) {
      // strands hang from the crown: fine round the head, long and nearly straight down it
      float a = atan(p.x, p.z);
      // (about 10 cm from the axis: a * 24 makes locks of 4 mm, a * 70 strands of 1.5 mm)
      float s1 = mix(0.5, sNoise3(vec3(a * 24.0, p.y * 1.4, 0.0)), sKeep(px * 240.0));
      float s2 = mix(0.5, sNoise3(vec3(a * 70.0, p.y * 2.6, 7.0)), sKeep(px * 700.0));
      s = 0.6 * s1 + 0.4 * s2;
    } else {
      // tight curls: ridges of a noise field
      s = 1.0 - abs(2.0 * sNoise3(p * 150.0) - 1.0);
      s = mix(0.6, s, sKeep(px * 150.0));
    }
    c *= k == 2 ? 0.8 + 0.4 * s : 0.72 + 0.5 * s;
    sH = (k == 2 ? 0.0005 : 0.0016) * s;
    sR = -0.28 + 0.14 * s;
  } else if (k == 3) {
    // cotton jersey: soft mottling and the gentle folds of a worn T-shirt
    float fold = sin(p.y * 46.0 + big * 7.0 + u * 11.0) * (0.4 + 0.6 * sNoise3(p * 4.0 + 1.3));
    c *= 0.95 + 0.07 * sFine(p, 90.0, px) - 0.05 * fold;
    sH = 0.0022 * fold + 0.00012 * sFine(p, 900.0, px);
    sR = 0.12;
  } else if (k == 4) {
    // denim: vertical slubs, the twill's diagonal, lighter where it is worn (thighs, knees), darker seams
    float slub = mix(0.5, sNoise3(vec3(u * 110.0, p.y * 7.0, 0.0)), sKeep(px * 110.0));
    float tw = sin((u + p.y) * 2400.0) * sKeep(px * 400.0);
    float front = smoothstep(0.15, 0.8, n.z);
    float wear = front * (smoothstep(0.55, 0.7, p.y) * (1.0 - smoothstep(0.84, 0.93, p.y)) + 0.8 * exp(-pow((p.y - 0.5) / 0.055, 2.0)));
    wear *= 0.55 + 0.9 * sNoise3(p * vec3(30.0, 9.0, 30.0));
    c *= 0.88 + 0.22 * slub + 0.05 * tw;
    c = mix(c, c * 1.6 + vec3(0.03, 0.036, 0.052), clamp(wear * 0.6, 0.0, 0.7));
    c *= 1.0 - 0.2 * smoothstep(0.9, 0.985, abs(n.x));
    float fold = sin(p.y * 44.0 + big * 7.0) * (0.4 + 0.6 * sNoise3(p * 4.0 + 2.1));
    c *= 1.0 - 0.04 * fold;
    sH = 0.0016 * fold * (1.0 - front * 0.4) + 0.00015 * tw;
    sR = 0.12;
  } else if (k == 5) {
    // cotton twill (chinos, shorts, caps): fine weave, folds at the knees, seams
    float fold = sin(p.y * 46.0 + big * 6.0) * (0.4 + 0.6 * sNoise3(p * 4.0 + 3.7));
    float tw = sin((u - p.y) * 3000.0) * sKeep(px * 500.0);
    c *= 0.95 + 0.08 * sFine(p, 70.0, px) - 0.045 * fold + 0.03 * tw;
    c *= 1.0 - 0.12 * smoothstep(0.9, 0.985, abs(n.x));
    sH = 0.0018 * fold + 0.0001 * tw;
    sR = 0.1;
  } else if (k == 6) {
    // wool suiting: heathered, very matte; a faint chalk stripe on dark cloth
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= 0.93 + 0.1 * sFine(p, 260.0, px) + 0.04 * sNoise3(p * 40.0);
    float st = 1.0 - smoothstep(0.0, 0.08, abs(fract(u * 75.0) - 0.5) - 0.42);
    c += vec3(0.022) * st * sKeep(px * 75.0 * 4.0) * (1.0 - smoothstep(0.05, 0.12, lum));
    sH = 0.0005 * sin(p.y * 40.0 + big * 5.0);
    sR = 0.17;
  } else if (k == 7) {
    // fleece: soft, fuzzy, blotchy
    c *= 0.93 + 0.11 * sNoise3(p * 42.0);
    sH = 0.0003 * sFine(p, 380.0, px) + 0.0012 * sin(p.y * 38.0 + big * 6.0);
    sR = 0.22;
  } else if (k == 8) {
    // leather: grain, creases where it bends, a satin shine that varies
    float cr = pow(1.0 - abs(2.0 * sNoise3(p * vec3(60.0, 22.0, 60.0)) - 1.0), 7.0);
    c *= 0.92 + 0.12 * sNoise3(p * 30.0) - 0.16 * cr;
    sH = 0.00022 * sFine(p, 520.0, px) - 0.0005 * cr;
    sR = -0.36 + 0.16 * sNoise3(p * 18.0) + 0.25 * cr;
  } else if (k == 9) {
    c *= 0.94 + 0.08 * sFine(p, 160.0, px);
    sR = 0.16;
  } else if (k == 10) {
    // nylon / uniform cloth: ripstop grid, a slight sheen, puffy folds
    float g = max(1.0 - smoothstep(0.0, 0.06, abs(fract(u * 70.0) - 0.5) - 0.44), 1.0 - smoothstep(0.0, 0.06, abs(fract(p.y * 70.0) - 0.5) - 0.44));
    c *= 0.96 + 0.05 * sNoise3(p * 30.0) + 0.04 * g * sKeep(px * 280.0);
    float fold = sin(p.y * 36.0 + big * 6.0);
    c *= 1.0 - 0.04 * fold;
    sH = 0.0016 * fold;
    sR = -0.16;
  } else if (k == 11) {
    // knit: ribs you can see
    float rib = 0.5 + 0.5 * sin(u * 6.2832 * 85.0);
    float keep = sKeep(px * 85.0 * 2.0);
    c *= 0.9 + 0.14 * mix(0.5, rib, keep);
    sH = 0.0009 * mix(0.5, rib, keep);
    sR = 0.2;
  } else if (k == 12) {
    // eyes and lenses: wet and glossy
    sR = -0.62;
  } else if (k == 14) {
    // plastic and lacquer (frames, buttons, headphones)
    sR = -0.42;
  }
  return c;
}
`;

/**
 * The people material: patterns by surface kind. The geometry needs a `cloth` attribute (one per vertex).
 * Only the main material of a character (cloth, skin, hair) gets it; the metal one stays as it is.
 */
export function patchCloth(m) {
  m.onBeforeCompile = (sh) => {
    if (skip()) return;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float cloth;\nflat varying float vCloth;\nvarying vec3 vClP;\nvarying vec3 vClN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = cloth;\nvClP = position;\nvClN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${CLOTH_FRAG}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec3 cn = normalize(vClN);
        float cu = abs(cn.x) > abs(cn.z) ? vClP.z : vClP.x;
        float cpx = length(fwidth(vClP));
        diffuseColor.rgb = clothShade(diffuseColor.rgb, vClP, cn, vCloth, cpx, cu);
      }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sR, 0.04, 1.0);');
  };
  m.customProgramCacheKey = () => `cloth${skip() ? 0 : 1}`;
  return m;
}

// ------------------------------------------------------------------------------------------------ cars
const PAINT_FRAG = /* glsl */`
uniform vec4 uDoors;   // z of the vertical door gaps on the sides (99 = none)
uniform vec4 uHood;    // bonnet: z of the gap across, z where it ends (windscreen), half width of its side gaps, on/off
uniform vec4 uBoot;    // boot lid: the same at the back
uniform float uRoofY;  // the gaps stop below this height
uniform float uLocal;  // 1: the model's own y is the height above the road (cars); 0: use the world's (the van's panels)
varying vec3 vPaP;
varying vec3 vPaN;
varying vec3 vPaW;
float sH = 0.0;
float sR = 0.0;
float sClear = 1.0;
${NOISE}
// 1 on a gap of half width w (metres) at d = 0
float gapLine(float d, float fw) { return 1.0 - smoothstep(0.0022, 0.0022 + fw * 1.2, abs(d)); }
vec3 paintShade(vec3 c, vec3 p, vec3 n, vec3 w) {
  float fz = fwidth(p.z), fx = fwidth(p.x);
  float gap = 0.0;
  if (uHood.w > 0.5) {
    float side = smoothstep(0.3, 0.6, abs(n.x)) * step(0.3, p.y) * step(p.y, uRoofY);
    for (int i = 0; i < 4; i++) gap = max(gap, gapLine(p.z - uDoors[i], fz) * side);
    float top = smoothstep(0.25, 0.5, n.y);
    gap = max(gap, gapLine(p.z - uHood.x, fz) * top * step(abs(p.x), uHood.z));
    gap = max(gap, gapLine(p.z - uHood.y, fz) * top * step(abs(p.x), uHood.z));
    gap = max(gap, gapLine(abs(p.x) - uHood.z, fx) * smoothstep(0.5, 0.75, n.y) * step(min(uHood.x, uHood.y), p.z) * step(p.z, max(uHood.x, uHood.y)));
    gap = max(gap, gapLine(p.z - uBoot.x, fz) * top * step(abs(p.x), uBoot.z));
    gap = max(gap, gapLine(abs(p.x) - uBoot.z, fx) * smoothstep(0.5, 0.75, n.y) * step(min(uBoot.x, uBoot.y), p.z) * step(p.z, max(uBoot.x, uBoot.y)));
  }
  c *= 1.0 - 0.8 * gap;
  sClear = 1.0 - gap;
  sH = -0.0015 * gap;
  // road grime low on the body (patterned in the model's own space, so it travels with the car); a little dust on top
  float hy = mix(w.y, p.y, uLocal);
  float g = (1.0 - smoothstep(0.1, 0.62, hy)) * (0.5 + 0.5 * sNoise3(p * vec3(5.0, 14.0, 5.0)));
  c = mix(c, c * 0.55 + vec3(0.055, 0.05, 0.045), 0.42 * g);
  c = mix(c, vec3(0.42, 0.4, 0.37), 0.035 * smoothstep(0.6, 0.95, n.y) * sNoise3(p * 3.0));
  sR = 0.32 * g;
  sClear *= 1.0 - 0.55 * g;
  return c;
}
`;

/**
 * Car paint with panel gaps and road grime. seams (car metres, z forward): { doors: [z...], hood: [zGap, zEnd, halfX],
 * boot: [zGap, zEnd, halfX], roofY } or null for none (vans and odd shapes: grime only).
 */
export function patchCarPaint(m, seams = null) {
  const d = seams?.doors || [];
  const U = {
    uDoors: { value: new THREE.Vector4(...[0, 1, 2, 3].map((i) => (i < d.length ? d[i] : 99))) },
    uHood: { value: new THREE.Vector4(...(seams ? [...seams.hood, 1] : [99, 99, 0, 0])) },
    uBoot: { value: new THREE.Vector4(...(seams ? [...seams.boot, 1] : [99, 99, 0, 0])) },
    uRoofY: { value: seams?.roofY ?? 0 },
    uLocal: { value: seams ? 1 : 0 },
  };
  m.onBeforeCompile = (sh) => {
    if (skip()) return;
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaP;\nvarying vec3 vPaN;\nvarying vec3 vPaW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPaP = position;\nvPaN = normal;\nvPaW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${PAINT_FRAG}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = paintShade(diffuseColor.rgb, vPaP, normalize(vPaN), vPaW);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sR, 0.04, 1.0);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= sClear;\n#endif');
  };
  m.customProgramCacheKey = () => `carpaint${skip() ? 0 : 1}`;
  return m;
}

const TYRE_FRAG = /* glsl */`
varying vec2 vTyUv;
float sH = 0.0;
float sR = 0.0;
${NOISE}
vec3 tyreShade(vec3 c, vec2 uv) {
  float fu = fwidth(uv.x), fv = fwidth(uv.y);
  float v = uv.y;
  float tread = smoothstep(0.3, 0.36, v) * (1.0 - smoothstep(0.64, 0.7, v));
  // blocks: two grooves round the tyre and slanted sipes across it
  float circ = max(1.0 - smoothstep(0.0, fv * 1.5 + 0.004, abs(v - 0.475) - 0.005), 1.0 - smoothstep(0.0, fv * 1.5 + 0.004, abs(v - 0.525) - 0.005));
  float t = uv.x * 64.0 + abs(v - 0.5) * 2.5;
  float sipe = 1.0 - smoothstep(0.0, fu * 64.0 * 1.5 + 0.02, abs(fract(t) - 0.5) - 0.42);
  sipe *= 1.0 - smoothstep(0.25, 0.7, fu * 64.0);
  float groove = max(circ, sipe) * tread;
  c *= 1.0 - 0.45 * groove;
  // sidewall: a raised band of lettering, slightly lighter rubber
  float band = (smoothstep(0.1, 0.12, v) - smoothstep(0.19, 0.21, v)) + (smoothstep(0.79, 0.81, v) - smoothstep(0.88, 0.9, v));
  float letters = step(0.55, sNoise3(vec3(uv.x * 220.0, v * 60.0, 0.0))) * (1.0 - smoothstep(0.3, 0.8, fu * 220.0));
  c *= 1.0 + 0.35 * band * letters;
  sH = -0.004 * groove + 0.0006 * band * letters;
  sR = 0.06 * tread - 0.1 * band;
  return c;
}
`;

/** Tyres: tread blocks and sidewall lettering from the lathe's own uv (u round the tyre, v across the profile). */
export function patchTyre(m) {
  m.onBeforeCompile = (sh) => {
    if (skip()) return;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTyUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTyUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${TYRE_FRAG}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = tyreShade(diffuseColor.rgb, vTyUv);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BUMP}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sR, 0.04, 1.0);');
  };
  m.customProgramCacheKey = () => `tyre${skip() ? 0 : 1}`;
  return m;
}

/** Where a body's panel gaps are (see carbody.js for the numbers in P). */
export function carSeams(P, fourDoor) {
  const mid = (P.roofF + P.roofB) / 2;
  const front = Math.min(P.cowl - 0.05, P.wz - 0.42); // just behind the front wheel arch
  const doors = fourDoor
    ? [front, mid - 0.05, Math.max(P.roofB + 0.02, -P.wz + 0.5)]
    : [front, Math.max(P.roofB + 0.14, -P.wz + 0.55)];
  return {
    doors,
    hood: [P.zF - 0.3, P.cowl - 0.02, P.W * 0.8],
    boot: [P.zR + 0.24, P.deckZ, P.W * 0.8],
    roofY: P.roof - 0.02,
  };
}
