// Small turntable renderer used by the phone's Building and Garage apps and by the wardrobe.
// Every preview draws with ONE shared WebGL renderer and copies the picture into its own 2D canvas:
// creating a renderer per preview made the browser run out of WebGL contexts and drop the game's
// own context (the whole screen went white after a few days of play).
import * as THREE from 'three';
import { toon } from './materials.js';

let shared = null;
function sharedRenderer() {
  if (shared) return shared;
  shared = new THREE.WebGLRenderer({ canvas: document.createElement('canvas'), antialias: true, alpha: false, preserveDrawingBuffer: true });
  shared.outputColorSpace = THREE.SRGBColorSpace;
  shared.shadowMap.enabled = true;
  shared.shadowMap.type = THREE.PCFShadowMap;
  return shared;
}

export class PreviewStage {
  constructor(canvas, { distance = 30, height = 14, target = new THREE.Vector3(0, 2.5, 0), fov = 38, ground = '#a7c957', bg = '#bfe3ff' } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.renderer = sharedRenderer();
    this.pr = Math.min(window.devicePixelRatio || 1, 2);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(bg);
    this.camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 500);
    this.scene.add(new THREE.HemisphereLight('#ffffff', '#6a8f5a', 1.6));
    const sun = new THREE.DirectionalLight('#fff3d6', 2.3);
    sun.position.set(14, 26, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const c = sun.shadow.camera; c.left = -20; c.right = 20; c.top = 20; c.bottom = -20; c.far = 80;
    sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
    this.sun = sun;
    if (ground) {
      const g = new THREE.Mesh(new THREE.CircleGeometry(40, 40), toon(ground));
      g.rotation.x = -Math.PI / 2;
      g.receiveShadow = true;
      this.scene.add(g);
    }
    this.distance = distance;
    this.height = height;
    this.target = target;
    this.angle = 0.5;
    this.autoRotate = true;
    this.object = null;
    this.running = false;
    this.drag = null;
    canvas.addEventListener('pointerdown', (e) => { this.drag = e.clientX; this.autoRotate = false; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (this.drag != null) { this.angle -= (e.clientX - this.drag) * 0.01; this.drag = e.clientX; } });
    canvas.addEventListener('pointerup', () => { this.drag = null; });
  }

  setObject(obj, { dispose } = {}) {
    if (this.object) { this.scene.remove(this.object); this.onRemove?.(this.object); }
    this.object = obj;
    this.onRemove = dispose;
    if (obj) this.scene.add(obj);
  }

  start(onFrame) {
    this.onFrame = onFrame;
    if (this.running) return;
    this.running = true;
    let last = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      this.frame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  stop() { this.running = false; }

  frame(dt) {
    const w = this.canvas.clientWidth || 300, h = this.canvas.clientHeight || 200;
    const pw = Math.max(1, Math.floor(w * this.pr)), ph = Math.max(1, Math.floor(h * this.pr));
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.autoRotate) this.angle += dt * 0.35;
    this.camera.position.set(this.target.x + Math.sin(this.angle) * this.distance, this.target.y + this.height, this.target.z + Math.cos(this.angle) * this.distance);
    this.camera.lookAt(this.target);
    this.onFrame?.(dt);
    if (!this.canvas.isConnected) return;
    const r = this.renderer, out = r.domElement;
    if (out.width !== pw || out.height !== ph) r.setSize(pw, ph, false);
    r.render(this.scene, this.camera);
    this.ctx.drawImage(out, 0, 0, pw, ph);
  }

  dispose() {
    this.stop();
    this.setObject(null);
    // the shared renderer stays; free what belonged to this preview
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.scene.traverse((o) => { if (o.isMesh && o.geometry?.type === 'CircleGeometry') { o.geometry.dispose(); } });
  }
}
