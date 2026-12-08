// Small turntable renderer used by the phone's Building app (upgrade preview) and by the wardrobe.
import * as THREE from 'three';
import { toon } from './materials.js';

export class PreviewStage {
  constructor(canvas, { distance = 30, height = 14, target = new THREE.Vector3(0, 2.5, 0), fov = 38, ground = '#a7c957', bg = '#bfe3ff' } = {}) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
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
    if (this.canvas.width !== Math.floor(w * this.renderer.getPixelRatio()) || this.canvas.height !== Math.floor(h * this.renderer.getPixelRatio())) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    if (this.autoRotate) this.angle += dt * 0.35;
    this.camera.position.set(this.target.x + Math.sin(this.angle) * this.distance, this.target.y + this.height, this.target.z + Math.cos(this.angle) * this.distance);
    this.camera.lookAt(this.target);
    this.onFrame?.(dt);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.stop();
    this.setObject(null);
    this.renderer.dispose();
  }
}
