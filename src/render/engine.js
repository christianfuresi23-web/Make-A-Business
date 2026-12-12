// Renderer, camera, sky, sun and the day/night lighting presets.
import * as THREE from 'three';
import { setMaxAnisotropy, setMaterialQuality } from './materials.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { makeSky, skyRadiance, luminance } from './sky.js';

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FRAG = `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vDir;
void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, bottom, smoothstep(0.0, 0.25, -h)); gl_FragColor = vec4(c, 1.0); }`;

// the sky as seen by reflections and ambient light (no depth trick, ground colour below the horizon, a sun)
const ENV_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const ENV_FRAG = `uniform vec3 top; uniform vec3 mid; uniform vec3 ground; uniform vec3 sunDir; uniform vec3 sunCol; varying vec3 vDir;
void main(){ vec3 d = normalize(vDir); float h = d.y;
  vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.6, h)) : mix(mid * 0.8, ground, smoothstep(0.0, 0.1, -h));
  float s = max(dot(d, normalize(sunDir)), 0.0);
  c += sunCol * (pow(s, 900.0) * 30.0 + pow(s, 24.0) * 0.5);
  gl_FragColor = vec4(c, 1.0); }`;

const PRESETS = {
  morning: { top: '#5b93cf', mid: '#f3d2b0', bottom: '#8a9a86', sun: '#ffdcb0', sunI: 2.6, hemiSky: '#cfe2f5', hemiGround: '#5e6450', hemiI: 0.55, fog: '#e6d3bf', env: 0.75, ground: '#5d5a52' },
  noon: { top: '#3b7fd0', mid: '#b9d7ef', bottom: '#8a9a86', sun: '#fff6e6', sunI: 3.1, hemiSky: '#dcebf8', hemiGround: '#6b6f5c', hemiI: 0.55, fog: '#c9dcec', env: 0.85, ground: '#66645d' },
  sunset: { top: '#44508f', mid: '#f29a6c', bottom: '#6e6276', sun: '#ffa865', sunI: 2.3, hemiSky: '#f3c7aa', hemiGround: '#4d4450', hemiI: 0.45, fog: '#d99c80', env: 0.6, ground: '#4a4440' },
  // after sunset the light is the sky's: soft, blue and still enough to see the street by
  dusk: { top: '#1c2350', mid: '#6d5688', bottom: '#2a2638', sun: '#b3b4f0', sunI: 0.75, hemiSky: '#8c95d0', hemiGround: '#2e2c40', hemiI: 0.75, fog: '#40395f', env: 0.6, ground: '#25232c' },
  night: { top: '#060a1a', mid: '#151c40', bottom: '#05070f', sun: '#9fb4ff', sunI: 0.45, hemiSky: '#5a68a8', hemiGround: '#15161f', hemiI: 0.55, fog: '#0c1129', env: 0.45, ground: '#101014' },
  lobby: { top: '#15110f', mid: '#1c1714', bottom: '#120e0c', sun: '#ffe2c0', sunI: 1.05, hemiSky: '#ffe3c8', hemiGround: '#3a2f2b', hemiI: 0.58, fog: '#17120f', env: 0.55, room: true },
  // inside the police station: cold strip lights; the yard has open sky above it
  station: { top: '#6f9ccc', mid: '#c9d8e4', bottom: '#8a8f94', sun: '#fff4e2', sunI: 2.4, hemiSky: '#e8eef5', hemiGround: '#55575c', hemiI: 0.5, fog: '#b9c4cc', env: 0.45, room: true },
  // inside a house: warm lamps, the key light from the ceiling
  house: { top: '#2b2622', mid: '#3b322b', bottom: '#1b1714', sun: '#ffe8cc', sunI: 0.9, hemiSky: '#fff0dc', hemiGround: '#5b4b3d', hemiI: 0.42, fog: '#2a231e', env: 0.32, room: true },
};

const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function mixHex(a, b, t) { return tmpA.set(a).lerp(tmpB.set(b), t).clone(); }

/** Piecewise linear lookup in a table of [x, y] pairs. */
function lookup(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (x <= x1) { const [x0, y0] = table[i - 1]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0); }
  }
  return table[table.length - 1][1];
}
// how high the sun is (degrees) through the day: low and warm at 08:00, highest after midday, just under the
// horizon at 20:00 (the blue hour, when the shop closes)
const SUN_ELEVATION = [[6, -2], [8, 21], [10, 44], [12.5, 61], [15, 47], [17, 25], [18.5, 9], [19.25, 2.6], [19.6, 0.4], [20, -1.1], [21, -5]];
// how bright the sky near the horizon is, like a camera's auto exposure would show it (linear, before tone mapping)
const SKY_LEVEL = [[6, 0.3], [8, 0.78], [12, 0.88], [16, 0.84], [18.5, 0.66], [19.25, 0.42], [19.6, 0.24], [20, 0.115], [21, 0.04]];
// the eye (and a camera) opens up as the light goes: brighter exposure after sunset
const EXPOSURE = [[18.5, 1], [19.3, 1.12], [20, 1.42], [21, 1.6]];

// last pass: a gentle vignette and a touch of contrast, in display space
const GRADE = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0.32 }, contrast: { value: 1.04 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float vignette; uniform float contrast; varying vec2 vUv;
void main(){ vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5;
  c.rgb = clamp((c.rgb - 0.5) * contrast + 0.5, 0.0, 1.0);
  c.rgb *= 1.0 - vignette * smoothstep(0.12, 0.62, dot(d, d) * 1.9);
  gl_FragColor = c; }`,
};
const tmpDir = new THREE.Vector3();
// three's ACES filmic curve for one channel (the fog is mixed in after tone mapping when there is no post pass)
function aces(v) {
  const x = v / 0.6;
  const a = x * (x + 0.0245786) - 0.000090537, b = x * (0.983729 * x + 0.432951) + 0.238081;
  return Math.min(1, Math.max(0, a / b));
}
const sunV = [0, 1, 0], dirV = [0, 0, 0], radA = [0, 0, 0], radB = [0, 0, 0];

export class Engine {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.quality = settings.quality || 'medium';
    setMaterialQuality(this.quality);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality !== 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov || 70, 1, 0.1, 1400);
    this.camera.position.set(0, 5, 10);

    this.hemi = new THREE.HemisphereLight('#e4f3ff', '#7a9a63', 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff8e8', 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 2.5; // soft edges (PCF with a wider kernel)
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this.sunDir = new THREE.Vector3(0.45, 0.8, 0.35).normalize();

    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color('#3d8fe0') }, mid: { value: new THREE.Color('#bfe3ff') }, bottom: { value: new THREE.Color('#9cc5a1') } },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 12), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
    this.scene.fog = new THREE.Fog('#cfe7fb', 120, 420);
    this.focus = new THREE.Vector3();
    // image based lighting: a studio room indoors, the current sky outdoors (refreshed when the sky changes)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.roomEnv = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.envMat = new THREE.ShaderMaterial({
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, ground: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, sunCol: { value: new THREE.Color() } },
      vertexShader: ENV_VERT, fragmentShader: ENV_FRAG, side: THREE.BackSide, depthWrite: false,
    });
    this.envScene = new THREE.Scene();
    this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.envMat));
    // outdoors: the physically based sky, and a copy of it (no sun disc) over a ground disc for the reflections
    this.physSky = makeSky();
    this.physSky.scale.setScalar(900);
    this.physSky.renderOrder = -10;
    this.scene.add(this.physSky);
    this.envSky = makeSky({ sunDisc: false, saturation: 0.5 });
    this.envSky.scale.setScalar(50);
    this.envGround = new THREE.Mesh(new THREE.CircleGeometry(60, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#555048', side: THREE.DoubleSide }));
    this.envGround.position.y = -1;
    this.envSkyScene = new THREE.Scene();
    this.envSkyScene.add(this.envSky, this.envGround);
    this.sunSky = new THREE.Vector3(0.3, 0.9, 0.3).normalize(); // where the sky draws the sun (may be under the horizon)
    this.skyGain = 0.1;
    this.fogHdr = new THREE.Color();
    this.skyEnvRT = null;
    this.envKey = '';
    this.envAt = 0;
    this.envRoom = false;
    this.envIntensity = 0.8;
    this.applyQuality();
    this.resize();
    this.setPreset('noon');
    window.addEventListener('resize', () => this.resize());
  }

  applyQuality() {
    const q = this.quality;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'low' ? Math.min(dpr, 1) * 0.8 : q === 'medium' ? Math.min(dpr, 1.25) : Math.min(dpr, 2));
    this.renderer.shadowMap.enabled = q !== 'low';
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.shadowRange = q === 'high' ? 55 : 40;
    const cam = this.sun.shadow.camera;
    cam.left = -this.shadowRange; cam.right = this.shadowRange; cam.top = this.shadowRange; cam.bottom = -this.shadowRange;
    cam.near = 1; cam.far = 260;
    cam.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
  }

  setQuality(q) {
    this.quality = q;
    setMaterialQuality(q); // new materials only: what is already built keeps its look until the next game
    this.applyQuality();
    if (this.composer) { this.composer.dispose(); this.composer = null; }
    this.resize();
  }
  setFov(f) { this.camera.fov = f; this.camera.updateProjectionMatrix(); }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  /** Blend between two presets (t 0..1). */
  setPresetMix(a, b, t) {
    const A = PRESETS[a], B = PRESETS[b];
    this.skyMat.uniforms.top.value.copy(mixHex(A.top, B.top, t));
    this.skyMat.uniforms.mid.value.copy(mixHex(A.mid, B.mid, t));
    this.skyMat.uniforms.bottom.value.copy(mixHex(A.bottom, B.bottom, t));
    this.sun.color.copy(mixHex(A.sun, B.sun, t));
    this.sun.intensity = A.sunI + (B.sunI - A.sunI) * t;
    this.hemi.color.copy(mixHex(A.hemiSky, B.hemiSky, t));
    this.hemi.groundColor.copy(mixHex(A.hemiGround, B.hemiGround, t));
    this.hemi.intensity = A.hemiI + (B.hemiI - A.hemiI) * t;
    this.scene.fog.color.copy(mixHex(A.fog, B.fog, t));
    this.envIntensity = (A.env ?? 0.8) + ((B.env ?? 0.8) - (A.env ?? 0.8)) * t;
    this.envRoom = !!(A.room && B.room);
    this.bloomThreshold = this.envRoom ? 0.95 : 2.2;
    if (this.envRoom) this.exposure = 1;
    this.sky.visible = this.envRoom;
    this.physSky.visible = !this.envRoom;
    this.envGround.material.color.copy(mixHex(A.ground || A.bottom, B.ground || B.bottom, t));
    if (!this.envRoom) {
      const u = this.envMat.uniforms;
      u.top.value.copy(this.skyMat.uniforms.top.value);
      u.mid.value.copy(this.skyMat.uniforms.mid.value);
      u.ground.value.copy(mixHex(A.ground || A.bottom, B.ground || B.bottom, t));
      u.sunCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.35);
    }
  }
  setPreset(name) {
    this.setPresetMix(name, name, 0);
    this.preset = name;
    // indoors the key light comes from above (the ceiling lamps)
    if (name === 'lobby') this.sunDir.set(0.32, 1, 0.5).normalize();
    if (name === 'station') this.sunDir.set(0.25, 1, 0.42).normalize();
    if (name === 'house') this.sunDir.set(0.06, 1, 0.1).normalize();
    const hour = { morning: 8, noon: 12.5, sunset: 18.5, dusk: 19.5, night: 21 }[name];
    if (hour) this.skyAt(hour);
    this.envAt = 0;
  }

  /** Points the scene at the right environment map; the sky one is rebuilt at most twice a second when it changed. */
  updateEnvironment() {
    const sc = this.scene;
    sc.environmentIntensity = this.envIntensity;
    if (this.envRoom) { sc.environment = this.roomEnv; return; }
    // coarse key: the sky drifts slowly, rebuilding the map for every tiny change would cost more than it shows
    const q = (c) => [c.r, c.g, c.b].map((v) => Math.round(v * 24)).join('.');
    const key = q(this.envGround.material.color) + this.sunSky.toArray().map((v) => Math.round(v * 40)).join() + Math.round(Math.log(this.skyGain) * 8);
    const now = performance.now();
    if (key !== this.envKey && (now - this.envAt > 4000 || !this.skyEnvRT)) {
      this.envKey = key;
      this.envAt = now;
      const eu = this.envSky.material.uniforms, pu = this.physSky.material.uniforms;
      eu.sunPosition.value.copy(this.sunSky);
      eu.skyGain.value = this.skyGain;
      eu.skyMax.value = Math.min(1.6, this.skyMax);
      eu.time.value = pu.time.value;
      const rt = this.pmrem.fromScene(this.envSkyScene, 0, 0.1, 100);
      if (this.skyEnvRT) this.skyEnvRT.dispose();
      this.skyEnvRT = rt;
    }
    if (this.skyEnvRT) sc.environment = this.skyEnvRT.texture;
  }

  /** Post-processing: bloom, ambient occlusion on high quality, a gentle grade (medium and high quality only). */
  setPost(on) { this.postOn = !!on; }

  makeComposer() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const high = this.quality === 'high';
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: high ? 4 : 2 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (high) {
      // contact shadows where walls meet the pavement, under cars, in corners; worked out at half resolution
      const ao = new GTAOPass(this.scene, this.camera, size.x / 2, size.y / 2);
      const setSize = ao.setSize.bind(ao);
      ao.setSize = (w, h) => setSize(Math.ceil(w / 2), Math.ceil(h / 2));
      ao.output = GTAOPass.OUTPUT.Default;
      ao.blendIntensity = 0.85;
      ao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.5, scale: 1.0, samples: 12 });
      ao.updatePdMaterial({ radius: 6, rings: 2, samples: 12 });
      // the sky and see-through things (beacons, glass, light beams) cast no occlusion
      const render = ao.render.bind(ao);
      const hidden = [];
      ao.render = (...args) => {
        this.sky.visible = this.physSky.visible = false;
        this.scene.traverseVisible((o) => { if (o.material && o.material.transparent) hidden.push(o); });
        for (const o of hidden) o.visible = false;
        render(...args);
        for (const o of hidden) o.visible = true;
        hidden.length = 0;
        this.sky.visible = this.envRoom;
        this.physSky.visible = !this.envRoom;
      };
      this.composer.addPass(ao);
      this.ao = ao;
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.28, 0.32, 0.95);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE);
    this.composer.addPass(this.grade);
  }

  /** Game clock in minutes (480 = 08:00 ... 1200 = 20:00). Returns how dark it is (0..1) for street lamps. */
  setClock(min) {
    const h = min / 60;
    let dark = 0;
    if (h < 10) this.setPresetMix('morning', 'noon', (h - 8) / 2);
    else if (h < 16) this.setPresetMix('noon', 'noon', 0);
    else if (h < 18.5) this.setPresetMix('noon', 'sunset', (h - 16) / 2.5);
    else if (h < 19.5) { this.setPresetMix('sunset', 'dusk', h - 18.5); dark = (h - 18.5) * 0.7; }
    // 20:00, closing time, is the blue hour: the street lamps are on but you can still see the street
    else { this.setPresetMix('dusk', 'night', Math.min(0.5, (h - 19.5))); dark = 0.7 + Math.min(1, (h - 19.5) * 2) * 0.3; }
    this.skyAt(h);
    // by day only the sun and its glare bloom; at dusk the lamps and lit windows do
    this.bloomThreshold = (2.2 - 1.0 * Math.min(1, dark)) / this.exposure;
    return dark;
  }

  /** Puts the sun (sky and light) where it is at hour h. */
  skyAt(h) {
    this.exposure = lookup(EXPOSURE, h);
    // the sun travels east -> west; the sky shows it where it really is, the light never comes from lower than
    // 12 degrees (long but readable shadows) and keeps lighting the street a little after sunset
    const k = Math.min(1, Math.max(0, (h - 7) / 14));
    const ang = Math.PI * (0.08 + 0.84 * k);
    const hx = Math.cos(ang), hz = 0.35, hl = Math.hypot(hx, hz);
    const el = lookup(SUN_ELEVATION, h) * (Math.PI / 180);
    this.sunSky.set((Math.cos(el) * hx) / hl, Math.sin(el), (Math.cos(el) * hz) / hl);
    const le = Math.max(el, 0.21);
    this.sunDir.set((Math.cos(le) * hx) / hl, Math.sin(le), (Math.cos(le) * hz) / hl);
    // the sky's brightness follows the time of day the way an eye adapts: measured at the horizon, across the sun
    sunV[0] = this.sunSky.x; sunV[1] = this.sunSky.y; sunV[2] = this.sunSky.z;
    dirV[0] = -this.sunSky.z; dirV[1] = 0.05; dirV[2] = this.sunSky.x;
    const n = Math.hypot(dirV[0], dirV[1], dirV[2]) || 1;
    dirV[0] /= n; dirV[1] /= n; dirV[2] /= n;
    this.skyGain = lookup(SKY_LEVEL, h) / Math.max(1e-5, luminance(skyRadiance(dirV, sunV, radA)));
    const u = this.physSky.material.uniforms;
    u.sunPosition.value.copy(this.sunSky);
    u.skyGain.value = this.skyGain;
    // how bright the brightest sky (the glow round the sun) may get: dazzling at noon, a soft glow at dusk
    this.skyMax = lookup([[8, 3.2], [17, 3.2], [19, 2.2], [20, 1.4], [21, 0.8]], h);
    u.skyMax.value = this.skyMax;
  }

  /**
   * Fog in the colour of the sky at the horizon where the camera looks (brighter and warmer towards the sun),
   * so distant streets melt into the sky instead of into a flat colour.
   */
  updateSkyFog() {
    const f = this.camera.getWorldDirection(tmpDir);
    let fx = f.x, fz = f.z;
    const l = Math.hypot(fx, fz) || 1;
    fx /= l; fz /= l;
    dirV[0] = fx * 0.9986; dirV[1] = 0.052; dirV[2] = fz * 0.9986;
    skyRadiance(dirV, sunV, radA);
    dirV[0] = -this.sunSky.z; dirV[1] = 0.052; dirV[2] = this.sunSky.x;
    const n = Math.hypot(dirV[0], dirV[2]) || 1;
    dirV[0] /= n; dirV[2] /= n;
    skyRadiance(dirV, sunV, radB);
    const lb = luminance(radB), la = luminance(radA);
    const cap = la > lb * 1.7 ? (lb * 1.7) / la : 1;
    const g = this.skyGain;
    this.fogHdr.setRGB((radA[0] * cap * 0.55 + radB[0] * 0.45) * g, (radA[1] * cap * 0.55 + radB[1] * 0.45) * g, (radA[2] * cap * 0.55 + radB[2] * 0.45) * g);
    // the same soft roll-off as the sky shader
    const fl = Math.max(1e-5, 0.2126 * this.fogHdr.r + 0.7152 * this.fogHdr.g + 0.0722 * this.fogHdr.b), m = this.skyMax || 3;
    this.fogHdr.multiplyScalar((m * (1 - Math.exp(-fl / m))) / fl);
    const fog = this.scene.fog.color;
    if (this.usingPost()) fog.copy(this.fogHdr);
    else { const e = this.exposure ?? 1; fog.setRGB(aces(this.fogHdr.r * e), aces(this.fogHdr.g * e), aces(this.fogHdr.b * e)); } // drawn after tone mapping
  }

  usingPost() { return this.postOn && this.quality !== 'low'; }

  setFog(near, far) { this.scene.fog.near = near; this.scene.fog.far = far; }

  /**
   * Lets the GPU compile the shaders of a part of the scene that is still hidden, in the background and with the
   * lights it will have when it is the only thing on screen, so showing it later doesn't freeze the game.
   */
  prewarm(root) {
    if (!this.renderer.compileAsync) return;
    const saved = [];
    for (const o of this.scene.children) {
      if (o === root || o.isLight || o === this.sky || o === this.physSky || o === this.sun.target) continue;
      saved.push([o, o.visible]);
      o.visible = false;
    }
    const was = root.visible;
    root.visible = true;
    try { this.renderer.compileAsync(this.scene, this.camera).catch(() => {}); } catch { /* compiled on first use instead */ }
    root.visible = was;
    for (const [o, v] of saved) o.visible = v;
  }

  /** Keep the shadow camera around the player so shadows stay sharp everywhere. */
  follow(x, y, z) {
    this.focus.set(x, y, z);
    const d = 120;
    // snap to texels to avoid shimmering
    const step = (this.shadowRange * 2) / this.sun.shadow.mapSize.x;
    const sx = Math.round(x / step) * step, sz = Math.round(z / step) * step;
    this.sun.target.position.set(sx, y, sz);
    this.sun.position.set(sx + this.sunDir.x * d, y + this.sunDir.y * d, sz + this.sunDir.z * d);
    this.sky.position.copy(this.camera.position);
    this.physSky.position.copy(this.camera.position);
  }

  render() {
    this.sky.position.copy(this.camera.position);
    this.physSky.position.copy(this.camera.position);
    this.physSky.material.uniforms.time.value = performance.now() / 1000;
    if (!this.envRoom) this.updateSkyFog();
    this.updateEnvironment();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.exposure ?? 1;
    if (this.usingPost()) {
      if (!this.composer) this.makeComposer();
      this.bloom.threshold = this.bloomThreshold ?? 0.95;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
