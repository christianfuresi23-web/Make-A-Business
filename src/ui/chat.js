// Chat between the players (T to write, Enter to send).
import { h } from './dom.js';
import { t } from '../i18n.js';

const KEEP = 40, SHOW_SECONDS = 14;

export class ChatUI {
  constructor(client) {
    this.c = client;
    this.list = h('div.chat-list');
    this.input = h('input.chat-input.hidden', { maxLength: 140, placeholder: t('chat.placeholder') });
    this.el = h('div.chat', this.list, this.input);
    client.ui.append(this.el);
    this.open = false;
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this.send(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.close(); }
      e.stopPropagation();
    });
  }

  add({ id, n, x }) {
    const mine = id === this.c.myId;
    const row = h(`div.chat-msg${mine ? '.mine' : ''}`, h('b', `${n}: `), x);
    row.dataset.t = String(performance.now());
    this.list.append(row);
    while (this.list.children.length > KEEP) this.list.firstChild.remove();
    this.list.scrollTop = this.list.scrollHeight;
    if (!mine) this.c.audio.play('chat');
  }

  show() {
    this.open = true;
    this.el.classList.add('open');
    this.input.classList.remove('hidden');
    this.input.placeholder = t('chat.placeholder');
    this.input.value = '';
    this.c.input.unlock();
    setTimeout(() => this.input.focus(), 0);
  }

  send() {
    const text = this.input.value.trim();
    if (text) this.c.send({ t: 'chat', text });
    this.close();
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.el.classList.remove('open');
    this.input.classList.add('hidden');
    this.input.blur();
    this.c.onChatClosed?.();
  }

  update() {
    const now = performance.now();
    for (const row of this.list.children) {
      const old = now - Number(row.dataset.t) > SHOW_SECONDS * 1000;
      row.classList.toggle('old', old && !this.open);
    }
  }
}
