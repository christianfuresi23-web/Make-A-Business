// Starting a game: host (runs the simulation on this computer and opens an online room) or join a friend's room.
import { GameServer, TICK } from '../sim/server.js';
import { localLink, HostNet, connectToHost } from '../net.js';
import { ROOM_CODE_ALPHABET } from '../config.js';
import { makeRoomCode } from '../util.js';
import { writeSlot } from '../storage.js';
import { t } from '../i18n.js';
import { GameClient } from './client.js';

const REJECT_KEYS = { full: 'join.full', version: 'join.version', dup: 'net.dup' };

/** Hosts a game in a save slot. Resolves { session } or { error }. */
export async function hostGame(app, { slot, save }) {
  const saveName = save?.meta?.name || `${app.profile.name || 'Player'} · ${new Date().toLocaleDateString()}`;
  // ?daylen=60 shortens the day (handy for testing the whole day/summary loop)
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  const dayLength = +q.get('daylen') || undefined;
  const server = new GameServer({
    save,
    saveName,
    dayLength,
    onSave: (data) => { try { writeSlot(slot, data); } catch (e) { console.warn('save failed', e); } },
  });
  const client = new GameClient(app, { isHost: true });
  const link = localLink(server, (msg) => client.onMessage(msg));
  client.connect(link);

  // the simulation runs at a fixed 10 Hz; catch up after the window was in the background
  let last = performance.now(), acc = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    acc += Math.min(1, (now - last) / 1000);
    last = now;
    for (let n = 0; acc >= TICK && n < 12; n++) { server.tick(TICK); acc -= TICK; }
  }, 25);

  const net = new HostNet(server);
  const code = makeRoomCode(ROOM_CODE_ALPHABET);
  client.setRoom({ code: null, online: false, opening: true });
  net.open(code).then((ok) => {
    if (!client.destroyed) client.setRoom({ code: ok ? code : null, online: ok, opening: false });
  });

  let closed = false;
  const session = {
    client,
    server,
    close({ save: doSave = false } = {}) {
      if (closed) return;
      closed = true;
      clearInterval(timer);
      if (doSave) server.save();
      net.close();
      try { link.close(); } catch { /* ignore */ }
      client.destroy();
    },
  };
  const res = await client.waitWelcome(6000);
  if (res !== 'ok') { session.close(); return { error: t('join.failed') }; }
  server.save(); // the slot is taken from now on
  return { session };
}

/** Joins a friend's room by code. Resolves { session } or { error }. */
export async function joinGame(app, code) {
  const client = new GameClient(app, { isHost: false });
  let link;
  try {
    link = await connectToHost(code, { onMessage: (msg) => client.onMessage(msg), onClose: () => client.onDisconnect() });
  } catch (e) {
    console.warn('join failed', e);
    client.destroy();
    return { error: t('join.failed') };
  }
  client.connect(link);
  const res = await client.waitWelcome(9000);
  if (res !== 'ok') {
    try { link.close(); } catch { /* ignore */ }
    client.destroy();
    return { error: t(REJECT_KEYS[res] || 'join.failed') };
  }
  client.setRoom({ code: code.trim().toUpperCase(), online: true, opening: false });
  let closed = false;
  return {
    session: {
      client,
      close() {
        if (closed) return;
        closed = true;
        try { link.close(); } catch { /* ignore */ }
        client.destroy();
      },
    },
  };
}
