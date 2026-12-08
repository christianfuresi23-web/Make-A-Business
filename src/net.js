// Networking. The host runs the GameServer; friends connect with a room code over WebRTC (PeerJS),
// so nobody has to open router ports. The host's own client uses an in-memory link.
import Peer from 'peerjs';
import { PEER_PREFIX } from './config.js';

export function peerOptions() {
  const q = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
  if (q.get('peerhost')) {
    return { host: q.get('peerhost'), port: +q.get('peerport') || 9000, path: q.get('peerpath') || '/', secure: false, debug: 1 };
  }
  return { debug: 1 };
}

/** In-memory link between the host's client and its own server. */
export function localLink(server, onMessage) {
  server.connect('local', (msg) => {
    const copy = typeof structuredClone === 'function' ? structuredClone(msg) : JSON.parse(JSON.stringify(msg));
    queueMicrotask(() => onMessage(copy));
  }, { host: true });
  return {
    send: (msg) => server.receive('local', msg),
    close: () => server.disconnect('local'),
  };
}

/** Opens the online room for a server. Resolves true when friends can join with the code. */
export class HostNet {
  constructor(server) {
    this.server = server;
    this.peer = null;
    this.code = null;
    this.online = false;
    this.conns = new Set();
  }

  open(code, timeoutMs = 9000) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        // offline: stop PeerJS from retrying forever in the background
        if (!ok) { try { this.peer?.destroy(); } catch { /* ignore */ } }
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      let peer;
      try { peer = new Peer(PEER_PREFIX + code, peerOptions()); } catch (e) { console.warn(e); finish(false); return; }
      this.peer = peer;
      peer.on('open', () => { this.code = code; this.online = true; finish(true); });
      peer.on('connection', (conn) => this.accept(conn));
      peer.on('error', (err) => { console.warn('[host peer]', err?.type || err); if (!this.online) finish(false); });
      peer.on('disconnected', () => {
        if (this.online && !peer.destroyed) setTimeout(() => { try { if (!peer.destroyed) peer.reconnect(); } catch { /* ignore */ } }, 2000);
      });
    });
  }

  accept(conn) {
    const id = `${conn.peer}:${Math.random().toString(36).slice(2, 7)}`;
    let open = false;
    conn.on('open', () => {
      open = true;
      this.conns.add(conn);
      this.server.connect(id, (msg) => { try { if (conn.open) conn.send(msg); } catch { /* ignore */ } });
    });
    conn.on('data', (msg) => { if (open) this.server.receive(id, msg); });
    const drop = () => { if (open) { open = false; this.conns.delete(conn); this.server.disconnect(id); } };
    conn.on('close', drop);
    conn.on('error', drop);
  }

  close() {
    for (const c of this.conns) { try { c.close(); } catch { /* ignore */ } }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.online = false;
  }
}

/** Connects to a friend's room. Resolves { send, close } or rejects. */
export function connectToHost(code, { onMessage, onClose }, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const peer = new Peer(undefined, peerOptions());
    const fail = (e) => { if (!settled) { settled = true; clearTimeout(timer); try { peer.destroy(); } catch { /* ignore */ } reject(e); } };
    const timer = setTimeout(() => fail(new Error('timeout')), timeoutMs);
    peer.on('error', (err) => { console.warn('[client peer]', err?.type || err); fail(err); });
    peer.on('open', () => {
      const conn = peer.connect(PEER_PREFIX + code.trim().toUpperCase(), { reliable: true, serialization: 'json' });
      conn.on('open', () => {
        settled = true; clearTimeout(timer);
        resolve({
          send: (msg) => { try { if (conn.open) conn.send(msg); } catch { /* ignore */ } },
          close: () => { try { conn.close(); peer.destroy(); } catch { /* ignore */ } },
        });
      });
      conn.on('data', (msg) => onMessage(msg));
      conn.on('close', () => { if (settled) onClose?.(); });
      conn.on('error', (e) => fail(e));
    });
  });
}
