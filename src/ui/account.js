// The account screen of the main menu, and the account button in its top-right corner.
import { h, clear, put } from './dom.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import {
  accountState, onAccount, signInWithGoogle, cancelGoogle, signInWithUsername, createUsernameAccount, signOutAccount,
} from '../cloud/account.js';
import { errorKey, USERNAME_MAX } from '../cloud/names.js';

// Google's own "G", as its sign-in buttons show it
const GOOGLE_G = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">'
  + '<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>'
  + '<path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>'
  + '<path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>'
  + '<path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>'
  + '</svg>';

// the colour of the small light next to the account name
const TONE = { synced: 'ok', syncing: 'busy', offline: 'idle', local: 'idle', error: 'bad', guest: 'idle' };
const STATUS_TEXT = { synced: 'acct.sync.synced', syncing: 'acct.sync.syncing', offline: 'acct.sync.offline', error: 'acct.sync.error', local: 'acct.sync.syncing' };

function tone(s) {
  if (!s.ready) return 'busy';
  if (!s.session) return 'warn';
  return TONE[s.sync.status] || 'idle';
}

/** The button in the menu's top-right corner: "Sign in" for a guest, otherwise the account's name. */
export function accountChip(onOpen) {
  const s = accountState();
  const btn = h('button.acct', { type: 'button', title: t('acct.title'), on: { click: onOpen } });
  if (s.account) put(btn, h(`span.dot.${tone(s)}`), h('span.nm', s.account.name));
  else put(btn, icon('account'), h('span', t('acct.signIn')));
  return btn;
}

/** The account screen. Returns { el, dispose }. */
export function accountScreen(app, { onBack }) {
  const panel = h('div.panel.menu-screen.account');
  const desktop = !!globalThis.mabAccount?.googleSignIn;
  let tab = 'signin';
  let error = null;

  const input = (type, autocomplete, max) => h('input.field-input', { type, autocomplete, maxLength: max, spellcheck: false, autocapitalize: 'off' });
  const user = input('text', 'username', USERNAME_MAX);
  const pass = input('password', 'current-password', 128);
  const pass2 = input('password', 'new-password', 128);
  const inputs = [user, pass, pass2];
  for (const el of inputs) el.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });

  const field = (label, el) => h('label.field', h('span.lbl', label), el);
  const backBtn = () => h('button.btn.white', { type: 'button', on: { click: onBack } }, icon('back'), t('menu.back'));

  async function attempt(fn) {
    error = null;
    render();
    try {
      await fn();
      pass.value = '';
      pass2.value = '';
    } catch (e) {
      console.warn('account', e);
      const key = errorKey(e);
      error = key === 'acct.err.closed' ? null : t(key);
      if (error) app.audio?.play('error');
    }
    render();
  }

  function submit() {
    if (accountState().busy) return;
    app.audio?.play('click');
    if (tab === 'signin') attempt(() => signInWithUsername(user.value, pass.value));
    else attempt(() => createUsernameAccount(user.value, pass.value, pass2.value));
  }

  function signedIn(s) {
    const a = s.account;
    put(panel,
      h('div.who',
        h('div.nm', a.name),
        h('div.via', t(a.method === 'google' ? 'acct.viaGoogle' : 'acct.viaPassword'))),
      h('div.syncline', h(`span.dot.${tone(s)}`), h('span', t(STATUS_TEXT[s.sync.status] || 'acct.sync.syncing'))),
      s.imported ? h('div.notice.info', t('acct.imported')) : null,
      error ? h('div.notice', error) : null,
      h('div.row.foot',
        backBtn(),
        h('div.grow'),
        h('button.btn.white', { type: 'button', disabled: !!s.busy, on: { click: () => { app.audio?.play('click'); attempt(signOutAccount); } } },
          s.busy === 'signout' ? t('acct.signingOut') : t('acct.signOut'))),
    );
  }

  function waitingForGoogle() {
    put(panel,
      h('div.waitline', h('span.spinner'), h('span', t(desktop ? 'acct.browser' : 'acct.popup'))),
      // in a browser the player closes Google's window to cancel
      desktop ? h('div.row.foot', h('div.grow'), h('button.btn.white', { type: 'button', on: { click: cancelGoogle } }, t('acct.cancel'))) : null,
    );
  }

  function signInForm(s) {
    const busy = s.busy;
    const expired = s.account && !s.session;
    // the creation form is taller: it drops the introduction, its own hint says what matters there
    if (expired) panel.append(h('div.notice.info.top', t('acct.expired', { name: s.account.name })));
    else if (tab === 'signin' || busy === 'google') panel.append(h('p.lead', t('acct.lead')));
    if (busy === 'google') { waitingForGoogle(); return; }
    if (s.googleAvailable) {
      panel.append(
        h('button.btn.white.google', { type: 'button', disabled: !!busy, on: { click: () => { app.audio?.play('click'); attempt(signInWithGoogle); } } },
          h('span.g', { html: GOOGLE_G }), t('acct.google')),
        h('div.or', h('span', t('acct.or'))),
      );
    }
    const create = tab === 'create';
    pass.setAttribute('autocomplete', create ? 'new-password' : 'current-password');
    for (const el of inputs) el.disabled = !!busy;
    const tabBtn = (k, key) => h(`button${tab === k ? '.on' : ''}`, {
      type: 'button',
      disabled: !!busy,
      on: { click: () => { if (tab !== k) { tab = k; error = null; app.audio?.play('click'); render(); } } },
    }, t(key));
    put(panel,
      h('div.tabs.acct-tabs', tabBtn('signin', 'acct.tabSignIn'), tabBtn('create', 'acct.tabCreate')),
      h('div.form',
        field(t('acct.username'), user),
        field(t('acct.password'), pass),
        create ? field(t('acct.password2'), pass2) : null,
        create ? h('p.hint', t('acct.rules'), ' ', t('acct.noRecovery')) : null),
      error ? h('div.notice', error) : null,
      h('div.row.foot',
        backBtn(),
        expired ? h('button.btn.white', { type: 'button', disabled: !!busy, on: { click: () => attempt(signOutAccount) } }, t('acct.signOut')) : null,
        h('div.grow'),
        h('button.btn', { type: 'button', disabled: !!busy, on: { click: submit } },
          busy === 'password' ? t(create ? 'acct.creating' : 'acct.working') : t(create ? 'acct.tabCreate' : 'acct.tabSignIn'))),
    );
  }

  function render() {
    const focused = inputs.includes(document.activeElement) ? document.activeElement : null;
    const s = accountState();
    clear(panel);
    panel.append(h('h2', t('acct.title')));
    if (s.mode === 'off') {
      put(panel, h('div.notice.info', t('acct.unavailable')), h('div.row.foot', backBtn()));
    } else if (!s.ready) {
      put(panel, h('div.waitline', h('span.spinner'), h('span', t('loading'))), h('div.row.foot', backBtn()));
    } else if (s.failed) {
      put(panel, h('div.notice', t('acct.err.cloud')), h('div.row.foot', backBtn()));
    } else if (s.account && s.session) {
      signedIn(s);
    } else {
      signInForm(s);
    }
    if (focused?.isConnected && !focused.disabled) focused.focus();
  }

  const off = onAccount(() => render());
  render();
  return { el: panel, dispose: off };
}
