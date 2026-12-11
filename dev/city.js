import * as THREE from 'three';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import { Engine } from '../src/render/engine.js';
import { CityView } from '../src/render/cityview.js';
import { generateCity, plotToWorld, BIZ } from '../src/sim/citygen.js';
import { BUSINESS_IDS } from '../src/config.js';
import { setLanguage } from '../src/i18n.js';
setLanguage('it');
const q = new URLSearchParams(location.search);
await document.fonts.load('600 40px "Barlow Condensed"');
const engine = new Engine(document.getElementById('c'), { quality: q.get('q') || 'medium', fov: 60 });
const city = generateCity(12345);
const t0 = performance.now();
const view = new CityView(city);
engine.scene.add(view.root);
const biz = city.plots.map((p, i) => ({ id: 'B' + i, type: BUSINESS_IDS[i % 12], plot: p.index, level: 1 + (i % 5), decor: i % 3 === 0 ? ['plants', 'neon', 'tv', 'parking', 'ac'] : [], cashier: i % 2 === 0, guard: i % 4 === 1, alarm: i % 3 === 1, ownerName: ['Marco', 'Giulia', 'Paco', 'Lia'][i % 4] }));
view.syncBusinesses(biz);
console.log('city build ms', Math.round(performance.now() - t0));
const pi = +(q.get('plot') || 0);
const plot = city.plots[pi];
const mode = q.get('mode') || 'plot';
const clock = +(q.get('clock') || 720);
const dark = engine.setClock(clock);
if (mode === 'plot') {
  const [fx, fz] = plotToWorld(plot, 0, 22);
  const [tx, tz] = plotToWorld(plot, 0, -2);
  engine.camera.position.set(fx + 8, 11, fz);
  engine.camera.lookAt(tx, 2, tz);
  engine.follow(tx, 0, tz);
} else if (mode === 'air') {
  engine.camera.position.set(0, 260, 330);
  engine.camera.lookAt(0, 0, 0);
  engine.follow(0, 0, 0);
} else if (mode === 'street') {
  const x = +(q.get('x') || 30), z = +(q.get('z') || 6);
  engine.camera.position.set(x, 2.2, z);
  engine.camera.lookAt(x + 40, 6, z + 4);
  engine.follow(x, 0, z);
}
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  view.update(dt, { dark, insidePlot: q.get('inside') ? pi : null });
  engine.render();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
console.log('draw calls', (() => { engine.render(); return engine.renderer.info.render.calls; })());
