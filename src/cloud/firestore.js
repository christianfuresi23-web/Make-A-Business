// The online copy, in Cloud Firestore, through its REST API (a few small requests, no extra library):
//   users/{uid}              { profile: JSON text, profileAt: time }
//   users/{uid}/slots/{1-3}  { data: JSON text, at: time }  or  { deleted: true, at: time }
// Saves are stored as text, so their nested arrays need no conversion and each one is a single document.
// Requests carry the player's Firebase sign-in token; the security rules (firestore.rules) only let each
// player read and write their own documents.
import { codeError } from './names.js';

const API = 'https://firestore.googleapis.com/v1';
/** A Firestore document holds at most 1 MiB: leave room for the field names. */
export const MAX_DOC_TEXT = 1000000;

export function encodeFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (typeof v === 'string') fields[k] = { stringValue: v };
    else if (typeof v === 'boolean') fields[k] = { booleanValue: v };
    else if (Number.isInteger(v)) fields[k] = { integerValue: String(v) };
    else if (typeof v === 'number') fields[k] = { doubleValue: v };
    else throw new Error(`unsupported field ${k}`);
  }
  return { fields };
}

export function decodeFields(doc) {
  const out = {};
  for (const [k, v] of Object.entries(doc?.fields || {})) {
    if ('stringValue' in v) out[k] = v.stringValue;
    else if ('integerValue' in v) out[k] = Number(v.integerValue);
    else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    else if ('booleanValue' in v) out[k] = !!v.booleanValue;
  }
  return out;
}

const STATUS_CODES = { 400: 'invalid-argument', 401: 'unauthenticated', 403: 'permission-denied', 404: 'not-found', 409: 'aborted', 429: 'resource-exhausted' };

export function firestoreRemote({ projectId, getToken, baseUrl = API, fetchImpl = (...a) => globalThis.fetch(...a) }) {
  const base = `${baseUrl}/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;

  async function call(method, path, body) {
    const token = await getToken();
    let res;
    try {
      res = await fetchImpl(`${base}/${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw codeError('network', e);
    }
    if (res.ok) return res.json();
    const info = await res.json().catch(() => ({}));
    const msg = String(info?.error?.message || '');
    // a missing document is normal; a missing database means Firestore was never created for the project
    // ("The database (default) does not exist for project …")
    const noDatabase = /database \S+ does not exist/i.test(msg);
    if (res.status === 404 && noDatabase) throw codeError('no-database');
    if (res.status === 404 && method === 'GET') return null;
    throw codeError(STATUS_CODES[res.status] || (res.status >= 500 ? 'unavailable' : 'cloud'), new Error(msg || `HTTP ${res.status}`));
  }

  const id = (uid) => encodeURIComponent(uid);

  return {
    async pull(uid) {
      const [user, list] = await Promise.all([call('GET', `users/${id(uid)}`), call('GET', `users/${id(uid)}/slots?pageSize=20`)]);
      const u = user ? decodeFields(user) : null;
      const slots = {};
      for (const doc of list?.documents || []) {
        const n = String(doc.name || '').split('/').pop();
        const f = decodeFields(doc);
        if (!Number.isFinite(f.at)) continue;
        slots[n] = f.deleted ? { at: f.at, deleted: true } : { at: f.at, data: f.data ?? null };
      }
      return { profile: u && typeof u.profile === 'string' && Number.isFinite(u.profileAt) ? { at: u.profileAt, data: u.profile } : null, slots };
    },
    async pushProfile(uid, { at, data }) {
      if (data.length > MAX_DOC_TEXT) throw codeError('too-big');
      await call('PATCH', `users/${id(uid)}`, encodeFields({ profile: data, profileAt: at }));
    },
    async pushSlot(uid, n, { at, data, deleted }) {
      if (!deleted && data.length > MAX_DOC_TEXT) throw codeError('too-big');
      await call('PATCH', `users/${id(uid)}/slots/${encodeURIComponent(n)}`, encodeFields(deleted ? { deleted: true, at } : { data, at }));
    },
  };
}
