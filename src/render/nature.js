// Natural shapes built from noise instead of cones and boxes: the hills round the town and the trees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Smooth value noise in 2D (0..1). */
export function noise2(x, y, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, s), b = hash(ix + 1, iy, s), c = hash(ix, iy + 1, s), d = hash(ix + 1, iy + 1, s);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm(x, y, s, oct = 5) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { v += a * noise2(x * f, y * f, s + i * 17); f *= 2.03; a *= 0.5; }
  return v;
}
// ridged noise: sharp crests, like eroded mountains
function ridged(x, y, s, oct = 5) {
  let v = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise2(x * f, y * f, s + i * 31) * 2 - 1); v += a * n * n; f *= 2.1; a *= 0.5; }
  return v;
}

const C = new THREE.Color();
const lerpC = (out, a, b, t) => out.copy(a).lerp(b, Math.min(1, Math.max(0, t)));

/**
 * A ring of hills and mountains between r0 and r1 around the town: low wooded hills first, rocky ridges with
 * a little snow behind. Coloured by height and slope, with soft normals.
 */
export function makeHills(seed = 1, { r0 = 560, r1 = 1150, rings = 30, segs = 300 } = {}) {
  const pos = [], col = [], idx = [];
  const forest = new THREE.Color('#3f5a2c'), meadow = new THREE.Color('#6d7d45'), rock = new THREE.Color('#77716a');
  const dark = new THREE.Color('#2f4426'), snow = new THREE.Color('#e9edf0');
  const tmp = new THREE.Color(), tmp2 = new THREE.Color();
  const height = (x, z) => {
    const r = Math.hypot(x, z);
    const t = (r - r0) / (r1 - r0);
    const rise = Math.min(1, Math.max(0, t / 0.35)); // up from the plain
    const k = 0.0042;
    const hills = fbm(x * k, z * k, seed) * 70 * rise;
    const mtn = Math.pow(ridged(x * k * 0.55 + 40, z * k * 0.55, seed + 3), 1.6) * 260 * Math.min(1, Math.max(0, (t - 0.25) / 0.45));
    return hills + mtn - 3;
  };
  for (let i = 0; i <= rings; i++) {
    // denser near the town where the hills are seen closest
    const t = i / rings;
    const r = r0 + (r1 - r0) * t * t * 0.4 + (r1 - r0) * t * 0.6;
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos.push(x, height(x, z), z);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + ((j + 1) % segs), c = (i + 1) * segs + j, d = (i + 1) * segs + ((j + 1) % segs);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nor = g.attributes.normal.array;
  for (let v = 0; v < pos.length / 3; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const slope = 1 - nor[v * 3 + 1];
    const n = noise2(x * 0.03, z * 0.03, seed + 9);
    lerpC(tmp, meadow, forest, 0.55 + n * 0.6);
    lerpC(tmp, tmp, dark, (y - 30) / 90);
    lerpC(tmp2, tmp, rock, (y - 95 + n * 30) / 60 + slope * 2.2 - 0.25);
    lerpC(C, tmp2, snow, (y - 175 + n * 40) / 30 - slope * 1.5);
    col.push(C.r, C.g, C.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  // aerial perspective: far hills turn hazy and blue, but never vanish into the fog like the town does
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
      float fogFactor = 0.8 * (1.0 - exp(-vFogDepth / 640.0));
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * vec3(0.86, 0.9, 1.0), fogFactor);
    #endif`);
  };
  m.customProgramCacheKey = () => 'hills';
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = false;
  mesh.castShadow = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

/** Bends every vertex of a geometry out or in along its direction from `c` by noise (organic lumps). */
function lump(g, amp, freq, seed, c = new THREE.Vector3()) {
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(c);
    const l = v.length() || 1;
    const n = fbm(v.x * freq + v.z * 0.37 * freq, v.y * freq + v.z * freq * 0.71, seed, 3);
    v.multiplyScalar((l + (n - 0.5) * 2 * amp) / l).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Vertex colours: darker deep inside and underneath, lighter on the sunny top (baked self-shadow). */
function shadeCrown(g, yLow, yHigh, cx = 0, cz = 0, rad = 1) {
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) - cx, y = p.getY(i), z = p.getZ(i) - cz;
    const up = Math.min(1, Math.max(0, (y - yLow) / (yHigh - yLow)));
    const out = Math.min(1, Math.hypot(x, z) / rad);
    const k = 0.5 + 0.38 * up + 0.2 * out + (noise2(x * 3, z * 3 + y * 2, 5) - 0.5) * 0.18;
    col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** A broadleaf crown: a cluster of lumpy blobs, unit-ish size, standing on y=0 at the top of the trunk. */
export function broadleafCrown(seed = 1) {
  const parts = [];
  const blobs = [[0, 1.5, 0, 1.45], [0.75, 1.15, 0.35, 1.0], [-0.7, 1.2, -0.25, 1.05], [0.1, 2.25, -0.2, 1.0], [-0.2, 1.05, 0.8, 0.9], [0.3, 1.1, -0.85, 0.85]];
  blobs.forEach(([x, y, z, r], i) => {
    const s = new THREE.IcosahedronGeometry(r, i === 0 ? 2 : 1);
    s.translate(x, y, z);
    lump(s, r * 0.18, 1.7, seed * 13 + i, new THREE.Vector3(x, y, z));
    parts.push(s);
  });
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  // soften the normals towards "out from the crown centre", so light wraps the crown like foliage does
  const n = g.attributes.normal, p = g.attributes.position;
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < n.count; i++) {
    v.fromBufferAttribute(p, i).sub(w.set(0, 1.5, 0)).normalize();
    w.fromBufferAttribute(n, i).lerp(v, 0.6).normalize();
    n.setXYZ(i, w.x, w.y, w.z);
  }
  return shadeCrown(g, 0.1, 3.0, 0, 0, 1.9);
}

/** A conifer: drooping tiers of ragged branches narrowing to a tip, standing on y=0. */
export function pineCrown(seed = 1) {
  const parts = [];
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = 1.75 * (1 - t * 0.82), y = 0.9 + t * 4.3, h = 1.35 - t * 0.35;
    const c = new THREE.ConeGeometry(r, h, 11, 2, true);
    c.translate(0, y, 0);
    const p = c.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k), yy = p.getY(k);
      const a = Math.atan2(z, x);
      const rr = Math.hypot(x, z);
      // ragged branch tips that hang down at the rim
      const jag = 1 + 0.22 * Math.sin(a * 5 + i * 1.7 + seed) + 0.12 * (noise2(a * 3, i, seed) - 0.5);
      p.setXYZ(k, x * jag, yy - (rr / Math.max(0.01, r)) * 0.25 * jag, z * jag);
    }
    parts.push(c.toNonIndexed());
    // the underside of the tier, so you never see through it
    const u = new THREE.CircleGeometry(r * 0.96, 11).rotateX(Math.PI / 2).translate(0, y - h / 2 - 0.12, 0);
    parts.push(u.toNonIndexed());
  }
  const g = mergeGeometries(parts);
  g.computeVertexNormals();
  return shadeCrown(g, 0.5, 5.8, 0, 0, 1.8);
}

/** A tapering trunk with a root flare. */
export function trunkGeometry(h = 1.8, r = 0.2) {
  const g = new THREE.CylinderGeometry(r * 0.7, r * 1.15, h, 8, 3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const flare = y < -h * 0.35 ? 1 + (-h * 0.35 - y) * 0.9 : 1;
    p.setXYZ(i, p.getX(i) * flare, y, p.getZ(i) * flare);
  }
  g.computeVertexNormals();
  return g;
}

/** Foliage: vertex-shaded, slightly translucent-looking green (instances tint it). */
export function foliageMaterial() {
  return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, color: '#ffffff' });
}
