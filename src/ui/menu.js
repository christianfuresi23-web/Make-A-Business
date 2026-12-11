// Main menu: new game / load game (3 save slots), join a friend, settings, account.
import { h, clear, put } from './dom.js';
import { icon } from './icons.js';
import { t } from '../i18n.js';
import { listSlots, deleteSlot, readSlot, firstFreeSlot, saveProfile } from '../storage.js';
import { GAME_VERSION, MAX_SLOTS } from '../config.js';
import { settingsPanel } from './settings.js';
import { accountChip, accountScreen } from './account.js';
import { accountState, onAccount, flushAccount } from '../cloud/account.js';

export class MainMenu {
  constructor(app) {
    this.app = app;
    this.el = h('div.menu');
    this.screen = 'home';
    this.error = null;
    this.dispose = null; // unsubscribes the current screen
    this.chip = null;
    this.waitingShown = false;
    onAccount((st) => this.onAccountChange(st));
  }

  onAccountChange(st) {
    if (!this.el.parentNode) return;
    if (this.chip?.isConnected) {
      const chip = accountChip(() => this.go('account'));
      this.chip.replaceWith(chip);
      this.chip = chip;
    }
    // the slot screens wait for the online copy, then show it
    if ((this.screen === 'new' || this.screen === 'load') && st.waiting !== this.waitingShown) this.render();
  }

  show(screen = 'home', error = null) {
    this.screen = screen;
    this.error = error;
    if (!this.el.parentNode) this.app.uiRoot.appendChild(this.el);
    this.render();
  }

  hide() {
    this.dispose?.();
    this.dispose = null;
    this.el.remove();
  }

  go(screen) { this.app.audio.play('click'); this.screen = screen; this.error = null; this.render(); }

  render() {
    const app = this.app;
    this.dispose?.();
    this.dispose = null;
    const el = clear(this.el);
    el.classList.toggle('home', this.screen === 'home');
    const prof = app.profile;
    this.chip = accountChip(() => this.go('account'));
    el.append(
      h('div.profile',
        this.chip,
        h('input.namebox', {
          value: prof.name, maxLength: 16, placeholder: t('menu.name'),
          on: { change: (e) => { prof.name = e.target.value.trim().slice(0, 16) || prof.name; saveProfile(prof); app.refreshLocalAppearance?.(); } },
        }),
        h('div.tokens', icon('coin'), ` ${prof.tokens}`),
      ),
      h('div.version', `${t('menu.version')} ${GAME_VERSION}`),
    );
    if (this.screen === 'home') {
      put(el,
        h('h1.logo', h('span.l1', 'Make a'), h('span.l2', 'Business')),
        this.error ? h('div.notice', this.error) : null,
        h('div.stack',
          h('button.btn.big', { on: { click: () => this.go('new') } }, t('menu.new')),
          h('button.btn.big.plate', { on: { click: () => this.go('load') } }, t('menu.load')),
          h('button.btn.big.plate', { on: { click: () => this.go('join') } }, t('menu.join')),
          h('button.btn.big.plate', { on: { click: () => this.go('settings') } }, t('menu.settings')),
          app.isElectron ? h('button.btn.big.ghost', {
            on: {
              click: async (e) => {
                // upload what the account still has queued, then close
                e.currentTarget.disabled = true;
                await flushAccount(3000);
                window.close();
              },
            },
          }, t('menu.quit')) : null,
        ),
      );
    } else if (this.screen === 'new' || this.screen === 'load') {
      el.append(this.slotsScreen(this.screen));
    } else if (this.screen === 'join') {
      el.append(this.joinScreen());
    } else if (this.screen === 'settings') {
      el.append(h('div.panel.menu-screen', h('h2', t('settings.title')), settingsPanel(app, { onBack: () => this.go('home') })));
    } else if (this.screen === 'account') {
      const scr = accountScreen(app, { onBack: () => this.go('home') });
      this.dispose = scr.dispose;
      el.append(scr.el);
    }
  }

  slotsScreen(mode) {
    const app = this.app;
    const slots = listSlots();
    const full = firstFreeSlot() === null;
    const waiting = accountState().waiting;
    this.waitingShown = waiting;
    const panel = h('div.panel.menu-screen');
    panel.append(h('h2', mode === 'new' ? t('slots.newTitle') : t('slots.loadTitle')));
    if (waiting) panel.append(h('div.notice.info.waitline', h('span.spinner'), h('span', t('acct.waitSync'))));
    else if (mode === 'new' && full) panel.append(h('div.notice', t('slots.full')));
    else if (mode === 'load' && slots.every((s) => !s)) panel.append(h('div.notice.info', t('slots.noSaves')));
    const grid = h('div.slots');
    for (let i = 1; i <= MAX_SLOTS; i++) {
      const s = slots[i - 1];
      const card = h(`div.slot${s ? '' : '.empty'}`);
      if (s) {
        const date = new Date(s.updatedAt || Date.now()).toLocaleString();
        card.append(
          h('div.no', t('slots.slot', { n: i })),
          h('div.name', s.name || 'Make A Business'),
          h('div.meta', t('slots.day', { d: s.day })),
          h('div.meta', t('slots.players', { n: s.players })),
          h('div.meta', t('slots.saved', { date })),
        );
        const actions = h('div.actions');
        if (mode === 'load') actions.append(h('button.btn.small.green', { disabled: waiting, on: { click: () => { app.audio.play('click'); app.startHost({ slot: i, save: readSlot(i) }); } } }, t('slots.play')));
        actions.append(h('button.btn.small.red', {
          disabled: waiting,
          on: {
            click: () => {
              app.audio.play('click');
              clear(actions);
              actions.append(
                h('div', { style: { fontWeight: 600, width: '100%' } }, t('slots.confirmDelete')),
                h('button.btn.small.red', { on: { click: () => { deleteSlot(i); app.audio.play('error'); this.render(); } } }, t('slots.yes')),
                h('button.btn.small.white', { on: { click: () => this.render() } }, t('slots.no')),
              );
            },
          },
        }, icon('trash'), t('slots.delete')));
        card.append(actions);
      } else {
        card.append(h('div.no', t('slots.slot', { n: i })), h('div.name', t('slots.empty')));
        if (mode === 'new') {
          card.append(h('div.actions', h('button.btn.small.green', { disabled: waiting, on: { click: () => { app.audio.play('click'); app.startHost({ slot: i, save: null }); } } }, t('slots.create'))));
        }
      }
      grid.append(card);
    }
    panel.append(grid, h('div.row', { style: { marginTop: '16px' } }, h('button.btn.white', { on: { click: () => this.go('home') } }, icon('back'), t('menu.back'))));
    return panel;
  }

  joinScreen() {
    const app = this.app;
    const input = h('input.code-input', { maxLength: 5, placeholder: 'ABCDE', value: '' });
    const status = h('div', { style: { fontWeight: 600, minHeight: '24px' } }, this.error || '');
    const btn = h('button.btn.big.green', {
      on: {
        click: async () => {
          const code = input.value.trim().toUpperCase();
          if (code.length < 4) { input.focus(); return; }
          app.audio.play('click');
          btn.disabled = true;
          status.textContent = t('join.connecting');
          const err = await app.startJoin(code);
          if (err) { btn.disabled = false; status.textContent = err; }
        },
      },
    }, t('join.connect'));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') btn.click(); });
    setTimeout(() => input.focus(), 50);
    return h('div.panel.menu-screen', { style: { width: 'min(520px, 94vw)' } },
      h('h2', t('join.title')),
      h('div.col', input, status, h('div.row', h('button.btn.white', { on: { click: () => this.go('home') } }, icon('back'), t('menu.back')), h('div.grow'), btn)));
  }
}
