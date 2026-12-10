// "New version available": checks the latest release on GitHub when the game starts (desktop .exe only)
// and, on "Update now", downloads it, closes the game and starts the new version.
import { h, clear } from './dom.js';
import { t } from '../i18n.js';

export async function checkForUpdate(root) {
  const api = window.mabUpdate;
  if (!api) return; // in a browser: nothing to update
  let info;
  try { info = await api.check(); } catch { return; }
  if (!info?.ok || !info.available) return;
  const bar = h('div');
  const status = h('div.upd-status');
  const later = h('button.btn.white', t('update.later'));
  const now = h('button.btn.green.big', t('update.now'));
  const box = h('div.panel.upd',
    h('h2', t('update.title')),
    h('p', t('update.text', { a: info.current, b: info.latest })),
    h('div.upd-bar.hidden', bar), status,
    h('div.row', { style: { gap: '10px', justifyContent: 'center' } }, later, now));
  const ov = h('div.overlay.upd-overlay', box);
  root.append(ov);
  later.onclick = () => ov.remove();
  now.onclick = async () => {
    now.disabled = true; later.disabled = true;
    box.querySelector('.upd-bar').classList.remove('hidden');
    api.onProgress((f) => { bar.style.width = `${Math.round(f * 100)}%`; clear(status).append(t('update.downloading', { p: Math.round(f * 100) })); });
    try {
      await api.download(info.url);
      if (!info.portable) { clear(status).append(t('update.manual')); window.open(`https://github.com/christianfuresi23-web/Make-A-Business/releases/latest`); return; }
      clear(status).append(t('update.restarting'));
      await api.install();
    } catch {
      clear(status).append(t('update.failed'));
      later.disabled = false;
    }
  };
}
