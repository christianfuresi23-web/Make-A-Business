// Online copies of the profile and the save slots of a signed-in account.
// The game keeps reading and writing its data synchronously through storage.js; this store is storage.js's
// backend. A guest uses the plain keys ('mab.profile', 'mab.save.N'). With an account the same keys live
// under 'mab.u.<uid>.…' on this computer, and every change is uploaded a moment later.
// Each item (the profile and every slot) carries the time of its last change: when the copy here and the
// online one differ, the newer one wins. A deleted slot leaves a dated marker, so the deletion travels too.
import { MAX_SLOTS } from '../config.js';

export const ITEMS = ['profile', ...Array.from({ length: MAX_SLOTS }, (_, i) => String(i + 1))];
const guestKey = (it) => (it === 'profile' ? 'mab.profile' : `mab.save.${it}`);
export const userKey = (uid, it) => (it === 'profile' ? `mab.u.${uid}.profile` : `mab.u.${uid}.save.${it}`);
const metaKey = (uid) => `mab.u.${uid}.sync`;
const ITEM_OF = Object.fromEntries(ITEMS.map((it) => [guestKey(it), it]));

/** True for failures that mean "no connection" rather than "the server said no". */
export function isNetworkError(e) {
  const c = String(e?.code || '');
  return c === 'network' || c === 'auth/network-request-failed' || c === 'unavailable' || e instanceof TypeError;
}

/**
 * raw: the real key-value storage (localStorage). onData(changedItems): called after newer data arrived from
 * online. Timers and the clock can be swapped for tests.
 */
export function createCloudStore({ raw, onData = null, now = () => Date.now(), delay = 1500, maxRetry = 60000, timers = globalThis } = {}) {
  let uid = null; // null: guest
  let meta = null; // { items: { profile: { at, dirty, deleted }, '1': … }, pulledAt }
  let remote = null; // { pull, pushProfile, pushSlot } while the online session is valid
  let fresh = false; // the online copy was read during this run: only then is it safe to upload
  let status = 'guest';
  let lastError = null;
  let timer = null;
  let retryMs = 0;
  let seq = 0;
  let chain = Promise.resolve(true);
  const listeners = new Set();

  const readMeta = (u) => {
    try {
      const m = JSON.parse(raw.getItem(metaKey(u)));
      return m && typeof m === 'object' && m.items ? m : { items: {} };
    } catch {
      return { items: {} };
    }
  };
  const writeMeta = () => { if (uid) raw.setItem(metaKey(uid), JSON.stringify(meta)); };
  const dirtyCount = () => (meta ? ITEMS.filter((it) => meta.items[it]?.dirty).length : 0);
  const stamp = (it) => Math.max(now(), (meta.items[it]?.at || 0) + 1);

  function state() {
    return { uid, status, pending: dirtyCount(), error: lastError ? String(lastError.code || lastError.message || lastError) : null, online: !!remote };
  }
  function setStatus(s, err = null) {
    status = s;
    lastError = err;
    for (const fn of listeners) fn(state());
  }
  function stopTimer() {
    if (timer) timers.clearTimeout(timer);
    timer = null;
  }
  function fail(e) { setStatus(isNetworkError(e) ? 'offline' : 'error', e); }
  function retryLater() {
    stopTimer();
    retryMs = Math.min(maxRetry, retryMs ? retryMs * 2 : 2000);
    timer = timers.setTimeout(() => { timer = null; refresh(); }, retryMs);
  }

  // ---------------------------------------------------------------- the backend storage.js writes through
  const keyFor = (k) => {
    const it = uid ? ITEM_OF[k] : null;
    return it ? userKey(uid, it) : k;
  };
  function touched(k, removed) {
    const it = uid ? ITEM_OF[k] : null;
    if (!it) return;
    meta.items[it] = removed ? { at: stamp(it), dirty: true, deleted: true } : { at: stamp(it), dirty: true };
    writeMeta();
    if (!remote) { if (status !== 'local') setStatus('local'); return; }
    if (!fresh) return; // the retry loop reads the online copy first, then uploads
    if (!timer) timer = timers.setTimeout(() => { timer = null; flush(); }, delay);
    if (status !== 'syncing') setStatus('syncing');
  }
  const backend = {
    getItem: (k) => raw.getItem(keyFor(k)),
    setItem: (k, v) => { raw.setItem(keyFor(k), v); touched(k, false); },
    removeItem: (k) => { raw.removeItem(keyFor(k)); touched(k, true); },
  };

  // ---------------------------------------------------------------- merging the online copy into this computer
  function merge(data) {
    const changed = [];
    for (const it of ITEMS) {
      const r = it === 'profile' ? data.profile : data.slots?.[it];
      const l = meta.items[it];
      const key = userKey(uid, it);
      if (r && (!l || r.at > l.at)) {
        // the online copy is newer
        if (r.deleted || r.data == null) raw.removeItem(key); else raw.setItem(key, r.data);
        meta.items[it] = r.deleted ? { at: r.at, dirty: false, deleted: true } : { at: r.at, dirty: false };
        changed.push(it);
      } else if (r && l && r.at === l.at) {
        l.dirty = false; // already the same version
      } else if (l?.deleted && !r) {
        l.dirty = false; // nothing online to delete
      } else if (raw.getItem(key) != null || l?.dirty || (l?.deleted && r)) {
        meta.items[it] = { ...(l || {}), at: l?.at || stamp(it), dirty: true }; // newer here, or missing online
      }
    }
    return changed;
  }

  /** First sign-in with an empty online account: this computer's guest profile and games go into it. */
  function importGuest() {
    let imported = false;
    for (const it of ITEMS) {
      const v = raw.getItem(guestKey(it));
      if (v == null) continue;
      raw.setItem(userKey(uid, it), v);
      meta.items[it] = { at: stamp(it), dirty: true };
      imported = true;
    }
    return imported;
  }

  // ---------------------------------------------------------------- uploading
  async function pushAll() {
    const u = uid, rem = remote;
    if (!u || !rem || !fresh) return dirtyCount() === 0;
    stopTimer();
    const todo = ITEMS.filter((it) => meta.items[it]?.dirty);
    if (!todo.length) { if (status !== 'synced') setStatus('synced'); return true; }
    if (status !== 'syncing') setStatus('syncing');
    try {
      for (const it of todo) {
        const l = meta.items[it];
        if (!l?.dirty) continue;
        const at = l.at;
        const val = raw.getItem(userKey(u, it));
        if (it === 'profile') {
          if (val != null) await rem.pushProfile(u, { at, data: val });
        } else {
          await rem.pushSlot(u, it, val == null ? { at, deleted: true } : { at, data: val });
        }
        if (uid !== u || remote !== rem) return false;
        // a newer change made during the upload stays queued
        const cur = meta.items[it];
        if (cur && cur.at === at) { cur.dirty = false; writeMeta(); }
      }
    } catch (e) {
      if (uid === u && remote === rem) { fail(e); retryLater(); }
      return false;
    }
    retryMs = 0;
    const left = dirtyCount();
    setStatus(left ? 'syncing' : 'synced');
    if (left && !timer) timer = timers.setTimeout(() => { timer = null; flush(); }, delay);
    return left === 0;
  }

  /** Uploads the queued changes now. Resolves true when nothing is left to upload. */
  function flush() {
    const p = chain.then(pushAll, pushAll);
    chain = p.catch(() => false);
    return p;
  }

  async function pullAndMerge(u, rem, { importGuestData = false, canSwitch = null } = {}) {
    const my = ++seq;
    stopTimer();
    if (uid === u && status !== 'syncing') setStatus('syncing');
    let data;
    try {
      data = await rem.pull(u);
    } catch (e) {
      if (my !== seq) return { ok: false, stale: true };
      if (uid === u) { remote = rem; fail(e); retryLater(); } else setStatus(uid ? 'local' : 'guest');
      return { ok: false, error: e };
    }
    if (my !== seq) return { ok: false, stale: true };
    if (uid !== u) {
      // never swap the data under a running game: the caller tries again later
      if (canSwitch && !canSwitch()) return { ok: false, deferred: true };
      uid = u; meta = readMeta(u); retryMs = 0;
    }
    remote = rem;
    const empty = !data.profile && ITEMS.every((it) => it === 'profile' || !data.slots?.[it]);
    const localEmpty = ITEMS.every((it) => raw.getItem(userKey(u, it)) == null && !meta.items[it]);
    const imported = importGuestData && empty && localEmpty ? importGuest() : false;
    const changed = merge(data);
    fresh = true;
    meta.pulledAt = now();
    writeMeta();
    if (changed.length && onData) onData(changed);
    await flush();
    return { ok: true, changed, imported };
  }

  /**
   * Signs this computer into an account's data: reads the online copy first, then switches to it, merges and
   * uploads what is newer here. If the online copy can't be read, an account never used here stays unswitched.
   */
  function attach(u, rem, { importGuest: imp = false, canSwitch = null } = {}) {
    if (uid === u) { remote = rem; fresh = false; }
    return pullAndMerge(u, rem, { importGuestData: imp, canSwitch });
  }

  /** Reads the online copy again (back in the menu, after a failure) and uploads what is newer here. */
  function refresh() {
    if (!uid || !remote) return Promise.resolve({ ok: false });
    return pullAndMerge(uid, remote);
  }

  return {
    backend,
    attach,
    refresh,
    flush,
    state,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** This computer already holds a copy of that account's profile. */
    hasLocal: (u) => raw.getItem(userKey(u, 'profile')) != null,
    /** Uses an account's copy on this computer, without going online (start-up, expired session). */
    useAccount(u) {
      seq++;
      stopTimer();
      if (uid !== u) { uid = u; meta = readMeta(u); }
      remote = null; fresh = false; retryMs = 0;
      setStatus('local');
    },
    /** Back to the guest data of this computer. */
    useGuest() {
      seq++;
      stopTimer();
      uid = null; meta = null; remote = null; fresh = false; retryMs = 0;
      setStatus('guest');
    },
    /** The online session ended: keep the account's copy here and queue changes for the next sign-in. */
    detach() {
      seq++;
      stopTimer();
      remote = null; fresh = false; retryMs = 0;
      setStatus(uid ? 'local' : 'guest');
    },
    dispose() { seq++; stopTimer(); },
  };
}
