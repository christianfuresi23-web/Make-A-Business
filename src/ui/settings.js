// Settings panel (used by the main menu and the pause menu).
import { h, clear, put } from './dom.js';
import { icon } from './icons.js';
import { t, LANGS, LANG_NAMES, setLanguage } from '../i18n.js';
import { saveSettings } from '../storage.js';

export function settingsPanel(app, { onBack, compact = false } = {}) {
  const s = app.settings;
  const root = h('div.col');
  const render = () => {
    clear(root);
    const seg = (values, cur, label, set) => h('div.seg', values.map((v) => h('button', {
      class: v === cur ? 'on' : '',
      on: { click: () => { app.audio.play('click'); set(v); persist(); render(); } },
    }, label(v))));
    const persist = () => { saveSettings(s); app.applySettings(); };
    const range = (min, max, step, val, onInput, fmt) => {
      const out = h('span', { style: { minWidth: '54px', textAlign: 'right' } }, fmt(val));
      const r = h('input', { type: 'range', min, max, step, value: val, on: { input: (e) => { onInput(+e.target.value); out.textContent = fmt(+e.target.value); persist(); } } });
      return h('div.row', r, out);
    };
    put(root,
      h('div.settings-grid',
        h('div', t('settings.sens')), range(0.2, 3, 0.05, s.sensitivity, (v) => { s.sensitivity = v; }, (v) => `${v.toFixed(2)}×`),
        h('div', t('settings.lang')), seg(LANGS, s.language, (l) => LANG_NAMES[l], (l) => { s.language = l; setLanguage(l); }),
        h('div', t('settings.volume')), range(0, 1, 0.05, s.volume, (v) => { s.volume = v; }, (v) => `${Math.round(v * 100)}%`),
        h('div', t('settings.quality')), seg(['low', 'medium', 'high'], s.quality, (q) => t(`settings.${q}`), (q) => { s.quality = q; }),
        h('div', t('settings.fov')), range(55, 100, 1, s.fov, (v) => { s.fov = v; }, (v) => `${v}°`),
        h('div', t('settings.invertY')), seg([false, true], s.invertY, (v) => icon(v ? 'check' : 'cross'), (v) => { s.invertY = v; }),
      ),
      compact ? null : h('h3', t('settings.controls')),
      compact ? null : h('div.keys',
        h('div', h('kbd', 'W'), h('kbd', 'A'), h('kbd', 'S'), h('kbd', 'D')), h('div', t('controls.move')),
        h('div', h('kbd', 'Shift')), h('div', t('controls.run')),
        h('div', h('kbd', 'Space')), h('div', t('controls.jump')),
        h('div', h('kbd', 'E'), ' / ', h('kbd', 'F')), h('div', t('controls.interact')),
        h('div', h('kbd', 'Tab')), h('div', t('controls.phone')),
        h('div', h('kbd', 'M')), h('div', t('controls.map')),
        h('div', h('kbd', 'V')), h('div', t('controls.camera')),
        h('div', h('kbd', 'Esc')), h('div', t('controls.pause')),
      ),
      onBack ? h('div.row', { style: { marginTop: '10px' } }, h('button.btn', { on: { click: () => { app.audio.play('click'); onBack(); } } }, t('menu.back'))) : null,
    );
  };
  render();
  return root;
}
