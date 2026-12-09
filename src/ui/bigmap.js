// Full-screen city map, opened and closed with M. You keep playing while it is open.
import { h, clear } from './dom.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import { buildMarkers } from './maprender.js';

const SIZE = 900;

export class BigMap {
  constructor(client) {
    this.c = client;
    this.canvas = h('canvas', { width: SIZE, height: SIZE });
    this.side = h('div.panel.mapside');
    this.el = h('div.bigmap.hidden', h('div.mapframe', this.canvas), this.side);
    client.ui.append(this.el);
    this.open = false;
    this.t = 0;
    this.lang = '';
  }

  toggle() { if (this.open) this.close(); else this.show(); }

  show() {
    this.open = true;
    this.el.classList.remove('hidden');
    this.t = 0;
    this.renderSide();
    this.c.audio.play('click');
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.add('hidden');
  }

  renderSide() {
    const lang = t('map.title');
    if (lang === this.lang) return;
    this.lang = lang;
    const leg = (ic, text, color) => h('div.leg', ic ? icon(ic) : h('span.dot', { style: { background: color } }), text);
    clear(this.side).append(
      h('h2', icon('map'), ' ', t('map.title')),
      h('div.leg', h('span.dot', { style: { background: '#ffd23f', width: '22px', height: '22px' } }), t('map.yourBiz')),
      h('div.leg', h('span.dot', { style: { background: '#ef476f', width: '22px', height: '22px' } }), t('map.rival')),
      h('div.leg', h('span.dot', { style: { background: '#ffffff', width: '22px', height: '22px' } }), t('map.other')),
      leg('police', t('map.station')),
      leg('package', t('map.drop')),
      leg(null, t('map.police'), '#3a86ff'),
      leg(null, t('map.players'), '#ff9f1c'),
      h('div', { style: { marginTop: '12px', fontWeight: 900 } }, h('kbd', 'M'), ' ', t('map.closeHint').replace(/^\[M\]\s*/, '')),
    );
  }

  update(dt) {
    if (!this.open) return;
    const c = this.c;
    if (!c.map || c.myScene !== 'city') { this.close(); return; }
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.08;
    this.renderSide();
    const ctx = this.canvas.getContext('2d');
    c.map.draw(ctx, {
      cx: 0, cz: 0, scale: SIZE / 680, size: SIZE,
      markers: buildMarkers(c, { policeNear: 90, labels: true }),
      me: { x: c.ctrl.pos.x, z: c.ctrl.pos.z, ry: c.ctrl.ry },
    });
  }
}
