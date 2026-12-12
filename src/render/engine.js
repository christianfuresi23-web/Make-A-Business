// Renderer, camera, sky, sun and the day/night lighting presets.
import * as THREE from 'three';
import { setMaxAnisotropy, setMaterialQuality } from './materials.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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
  dusk: { top: '#1c2350', mid: '#6d5688', bottom: '#2a2638', sun: '#a5a0f0', sunI: 0.9, hemiSky: '#7f80c0', hemiGround: '#28263a', hemiI: 0.4, fog: '#40395f', env: 0.35, ground: '#25232c' },
  night: { top: '#060a1a', mid: '#151c40', bottom: '#05070f', sun: '#9fb4ff', sunI: 0.5, hemiSky: '#4d5a92', hemiGround: '#11121c', hemiI: 0.35, fog: '#0c1129', env: 0.22, ground: '#101014' },
  lobby: { top: '#15110f', mid: '#1c1714', bottom: '#120e0c', sun: '#ffe2c0', sunI: 1.05, hemiSky: '#ffe3c8', hemiGround: '#3a2f2b', hemiI: 0.58, fog: '#17120f', env: 0.55, room: true },
  // inside the police station: cold strip lights; the yard has open sky above it
  station: { top: '#6f9ccc', mid: '#c9d8e4', bottom: '#8a8f94', sun: '#fff4e2', sunI: 2.4, hemiSky: '#e8eef5', hemiGround: '#55575c', hemiI: 0.5, fog: '#b9c4cc', env: 0.45, room: true },
  // inside a house: warm lamps, the key light from the ceiling
  house: { top: '#2b2622', mid: '#3b322b', bottom: '#1b1714', sun: '#ffe8cc', sunI: 0.9, hemiSky: '#fff0dc', hemiGround: '#5b4b3d', hemiI: 0.42, fog: '#2a231e', env: 0.32, room: true },
};

const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function mixHex(a, b, t) { return tmpA.set(a).lerp(tmpB.set(b), t).clone(); }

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
    this.envAt = 0;
  }

  /** Points the scene at the right environment map; the sky one is rebuilt at most twice a second when it changed. */
  updateEnvironment() {
    const sc = this.scene;
    sc.environmentIntensity = this.envIntensity;
    if (this.envRoom) { sc.environment = this.roomEnv; return; }
    const u = this.envMat.uniforms;
    u.sunDir.value.copy(this.sunDir);
    // coarse key: the sky drifts slowly, rebuilding the map for every tiny change would cost more than it shows
    const q = (c) => [c.r, c.g, c.b].map((v) => Math.round(v * 24)).join('.');
    const key = [u.top.value, u.mid.value, u.ground.value, u.sunCol.value].map(q).join('|') + this.sunDir.toArray().map((v) => Math.round(v * 8)).join();
    const now = performance.now();
    if (key !== this.envKey && (now - this.envAt > 4000 || !this.skyEnvRT)) {
      this.envKey = key;
      this.envAt = now;
      const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 100);
      if (this.skyEnvRT) this.skyEnvRT.dispose();
      this.skyEnvRT = rt;
    }
    if (this.skyEnvRT) sc.environment = this.skyEnvRT.texture;
  }

  /** Bloom + filmic tone mapping (used in the lobby, medium and high quality only). */
  setPost(on) { this.postOn = !!on; }

  makeComposer() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.quality === 'high' ? 4 : 2 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.34, 0.42, 0.96);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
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
    // the sun travels east -> west
    const k = Math.min(1, Math.max(0, (h - 7) / 14));
    const ang = Math.PI * (0.08 + 0.84 * k);
    this.sunDir.set(Math.cos(ang), Math.max(0.18, Math.sin(ang)), 0.35).normalize();
    return dark;
  }

  setFog(near, far) { this.scene.fog.near = near; this.scene.fog.far = far; }

  /**
   * Lets the GPU compile the shaders of a part of the scene that is still hidden, in the background and with the
   * lights it will have when it is the only thing on screen, so showing it later doesn't freeze the game.
   */
  prewarm(root) {
    if (!this.renderer.compileAsync) return;
    const saved = [];
    for (const o of this.scene.children) {
      if (o === root || o.isLight || o === this.sky || o === this.sun.target) continue;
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
  }

  render() {
    this.sky.position.copy(this.camera.position);
    this.updateEnvironment();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    if (this.postOn && this.quality !== 'low') {
      if (!this.composer) this.makeComposer();
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
