// The outdoor sky: three's physically based sky (Rayleigh + Mie scattering, sun disc, drifting clouds) with a
// brightness gain, plus the same scattering model on the CPU so the fog and the horizon always match.
import { Sky } from 'three/addons/objects/Sky.js';

export const SKY_PARAMS = { turbidity: 2.4, rayleigh: 1.15, mieCoefficient: 0.005, mieDirectionalG: 0.8 };

const TOTAL_RAYLEIGH = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE_CONST = [1.8399918514433978e14, 2.7798023919660528e14, 4.0790479543861094e14];
const BASE = [0, 0.0003, 0.00075];

function sunIntensity(zenithCos) {
  const c = Math.max(-1, Math.min(1, zenithCos));
  return 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(c)) / 1.5)));
}

/**
 * Radiance of the sky (before the gain) seen along the unit direction d with the sun along the unit vector s,
 * exactly as the sky shader computes it without clouds. Writes [r, g, b] (linear) into out.
 */
export function skyRadiance(d, s, out = [0, 0, 0], p = SKY_PARAMS) {
  const sunE = sunIntensity(s[1]);
  const mie = 0.434 * (0.2 * p.turbidity * 10e-18) * p.mieCoefficient;
  const zen = Math.acos(Math.max(0, d[1]));
  const inv = 1 / (Math.cos(zen) + 0.15 * Math.pow(93.885 - (zen * 180) / Math.PI, -1.253));
  const sR = 8.4e3 * inv, sM = 1.25e3 * inv;
  const ct = d[0] * s[0] + d[1] * s[1] + d[2] * s[2];
  const x = ct * 0.5 + 0.5;
  const rPhase = 0.05968310365946075 * (1 + x * x);
  const g = p.mieDirectionalG, g2 = g * g;
  const mPhase = 0.07957747154594767 * ((1 - g2) / Math.pow(1 - 2 * g * ct + g2, 1.5));
  const w = Math.min(1, Math.max(0, Math.pow(1 - s[1], 5)));
  for (let i = 0; i < 3; i++) {
    const bR = TOTAL_RAYLEIGH[i] * p.rayleigh, bM = MIE_CONST[i] * mie;
    const fex = Math.exp(-(bR * sR + bM * sM));
    const ratio = (bR * rPhase + bM * mPhase) / (bR + bM);
    let lin = Math.pow(sunE * ratio * (1 - fex), 1.5);
    lin *= 1 - w + w * Math.pow(sunE * ratio * fex, 0.5);
    out[i] = (lin + 0.1 * fex) * 0.04 + BASE[i];
  }
  return out;
}

export const luminance = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/** The sky mesh, with a `skyGain` uniform that scales everything it draws. */
export function makeSky({ sunDisc = true, clouds = 0.32, saturation = 1 } = {}) {
  const sky = new Sky();
  const m = sky.material;
  m.uniforms.skyGain = { value: 1 };
  m.uniforms.skyMax = { value: 3 };
  m.uniforms.skySat = { value: 1 };
  // the gain keeps the sky as bright as an eye adapted to the hour sees it; near a low sun that would be a
  // blinding wall, so the brightest parts roll off smoothly towards skyMax
  m.fragmentShader = m.fragmentShader
    .replace('uniform float time;', 'uniform float time;\nuniform float skyGain;\nuniform float skyMax;\nuniform float skySat;')
    .replace('gl_FragColor = vec4( texColor, 1.0 );', `vec3 sc = texColor * skyGain;
      float sl = max(dot(sc, vec3(0.2126, 0.7152, 0.0722)), 1e-5);
      sc *= skyMax * (1.0 - exp(-sl / skyMax)) / sl;
      sc = mix(vec3(sl), sc, skySat);
      gl_FragColor = vec4( sc, 1.0 );`);
  const u = m.uniforms;
  u.turbidity.value = SKY_PARAMS.turbidity;
  u.rayleigh.value = SKY_PARAMS.rayleigh;
  u.mieCoefficient.value = SKY_PARAMS.mieCoefficient;
  u.mieDirectionalG.value = SKY_PARAMS.mieDirectionalG;
  u.showSunDisc.value = sunDisc ? 1 : 0;
  u.skySat.value = saturation;
  u.cloudCoverage.value = clouds;
  u.cloudDensity.value = 0.45;
  u.cloudElevation.value = 0.55;
  u.cloudScale.value = 0.00022;
  u.cloudSpeed.value = 0.00001;
  sky.frustumCulled = false;
  return sky;
}
