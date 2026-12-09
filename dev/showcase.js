// Dev page: characters and cars side by side (open /dev/showcase.html with the dev server).
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Character, npcAppearance, DRIVER_APPEARANCE } from '../src/render/character.js';
import { makeCar } from '../src/render/props.js';
import { DEFAULT_APPEARANCE } from '../src/config.js';
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#8ecae6');
const pm = new THREE.PMREMGenerator(renderer);
scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
const cam = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.1, 100);
const q = new URLSearchParams(location.search);
if (q.get('cars')) { cam.position.set(0, 4.5, 13); cam.lookAt(0, 0.6, 0); } else { cam.position.set(0, 2.2, 8.5); cam.lookAt(0, 1.0, 0); }
scene.add(new THREE.HemisphereLight('#ffffff', '#6a994e', 1.6));
const sun = new THREE.DirectionalLight('#fff3d6', 2.2); sun.position.set(4, 8, 6); sun.castShadow = true; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshToonMaterial({ color: '#a7c957' }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
const chars = [];
if (q.get('cars')) {
  const cars = [makeCar('#ff6a00', { iridescent: false }), makeCar('#7b2ff7', { iridescent: true }), makeCar('#00b4a6'), makeCar(null, { police: true }), makeCar(null, { taxi: true, wheels: 'dynamic' })];
  cars.forEach((c, i) => { c.position.set((i - 2) * 2.6, 0, (i % 2) * -3); c.rotation.y = 0.6; scene.add(c); });
} else {
  const list = [
    [{ ...DEFAULT_APPEARANCE }, { outline: true }, 0],
    [{ ...DEFAULT_APPEARANCE, hair: 'afro', hairColor: '#2b1b0e', hat: 'none', top: 'suit', topColor: '#118ab2', glasses: 'round', skin: '#8d5524' }, { outline: true }, 1],
    [{ ...DEFAULT_APPEARANCE, hair: 'long', hairColor: '#e8c872', hat: 'crown', top: 'tank', topColor: '#ff70a6', bottom: 'skirt', bottomColor: '#8338ec', glasses: 'star', acc: 'cape' }, { outline: true }, 7],
    [DRIVER_APPEARANCE, { kind: 'driver', outline: true }, 0],
    [npcAppearance(5, 'police'), { kind: 'police' }, 2],
    [npcAppearance(9, 'boss'), { kind: 'boss' }, 1],
    [{ ...DEFAULT_APPEARANCE, hair: 'spiky', hat: 'none', hairColor: '#d62828', top: 'hoodie', topColor: '#06d6a0' }, { outline: true }, 4],
  ];
  list.forEach(([app, opts, anim], i) => {
    const c = new Character(app, opts); c.root.position.x = (i - (list.length - 1) / 2) * 1.6; c.root.rotation.y = 0.25; scene.add(c.root); c.anim0 = anim; chars.push(c);
  });
}
let last = performance.now();
function loop(now) { const dt = Math.min(0.05, (now - last) / 1000); last = now; chars.forEach((c) => c.update(dt, c.anim0)); renderer.render(scene, cam); requestAnimationFrame(loop); }
requestAnimationFrame(loop);
window.__ready = true;
