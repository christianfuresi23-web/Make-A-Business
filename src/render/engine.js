// Renderer, camera, sky, sun and the day/night lighting presets.
import * as THREE from 'three';
import { setMaxAnisotropy } from './materials.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SKY_VERT = `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }`;
const SKY_FRAG = `uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vDir;
void main(){ float h = vDir.y; vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, bottom, smoothstep(0.0, 0.25, -h)); gl_FragColor = vec4(c, 1.0); }`;

const PRESETS = {
  morning: { top: '#5fa8e8', mid: '#ffd9b0', bottom: '#9cc5a1', sun: '#ffe2b8', sunI: 2.0, hemiSky: '#cfe8ff', hemiGround: '#6a8f5a', hemiI: 1.45, fog: '#f2dcc4' },
  noon: { top: '#3d8fe0', mid: '#bfe3ff', bottom: '#9cc5a1', sun: '#fff8e8', sunI: 2.5, hemiSky: '#e4f3ff', hemiGround: '#7a9a63', hemiI: 1.55, fog: '#cfe7fb' },
  sunset: { top: '#4b4f9c', mid: '#ff9e6b', bottom: '#7d6b8f', sun: '#ffb070', sunI: 1.9, hemiSky: '#ffd2b0', hemiGround: '#5d4f6b', hemiI: 1.25, fog: '#f0a987' },
  dusk: { top: '#1d2357', mid: '#7f5a9e', bottom: '#2b2540', sun: '#a9a3ff', sunI: 0.8, hemiSky: '#8f8fd6', hemiGround: '#2d2a44', hemiI: 0.95, fog: '#4a3f6e' },
  night: { top: '#070b1e', mid: '#18204a', bottom: '#05070f', sun: '#9fb6ff', sunI: 0.55, hemiSky: '#5b6aa8', hemiGround: '#141522', hemiI: 0.6, fog: '#0d1230' },
  lobby: { top: '#15110f', mid: '#1c1714', bottom: '#120e0c', sun: '#ffe2c0', sunI: 1.05, hemiSky: '#ffe3c8', hemiGround: '#3a2f2b', hemiI: 0.58, fog: '#17120f' },
};

const tmpA = new THREE.Color(), tmpB = new THREE.Color();
function mixHex(a, b, t) { return tmpA.set(a).lerp(tmpB.set(b), t).clone(); }

export class Engine {
  constructor(canvas, settings) {
    this.canvas = canvas;
    this.settings = settings;
    this.quality = settings.quality || 'medium';
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality !== 'low', powerPreference: 'high-performance', stencil: false });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setMaxAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(settings.fov || 70, 1, 0.1, 1400);
    this.camera.position.set(0, 5, 10);

    this.hemi = new THREE.HemisphereLight('#e4f3ff', '#7a9a63', 1.5);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff8e8', 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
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
  }
  setPreset(name) {
    this.setPresetMix(name, name, 0);
    this.preset = name;
    // indoors the key light comes from above (the ceiling lamps)
    if (name === 'lobby') this.sunDir.set(0.32, 1, 0.5).normalize();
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
    else { this.setPresetMix('dusk', 'night', Math.min(1, (h - 19.5) * 2)); dark = 0.7 + Math.min(1, (h - 19.5) * 2) * 0.3; }
    // the sun travels east -> west
    const k = Math.min(1, Math.max(0, (h - 7) / 14));
    const ang = Math.PI * (0.08 + 0.84 * k);
    this.sunDir.set(Math.cos(ang), Math.max(0.18, Math.sin(ang)), 0.35).normalize();
    return dark;
  }

  setFog(near, far) { this.scene.fog.near = near; this.scene.fog.far = far; }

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
    if (this.postOn && this.quality !== 'low') {
      if (!this.composer) this.makeComposer();
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.0;
      this.composer.render();
    } else {
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.renderer.render(this.scene, this.camera);
    }
  }
}
