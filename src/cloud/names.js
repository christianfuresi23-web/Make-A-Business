// Usernames, and what a failed sign-in means for the player.
// A username account is a Firebase email/password account whose address is made up from the name: nobody
// ever receives mail there (the .invalid domain is reserved for exactly this), so the name is all that counts.
export const ACCOUNT_EMAIL_DOMAIN = 'players.makeabusiness.invalid';
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 6;

const USERNAME_RE = /^[a-z0-9](?:[a-z0-9_-]|\.(?!\.))*[a-z0-9]$/;

export const normalizeUsername = (name) => String(name || '').trim().toLowerCase();

/** null when fine, otherwise the translation key of the problem. */
export function usernameProblem(name) {
  const n = normalizeUsername(name);
  if (n.length < USERNAME_MIN || n.length > USERNAME_MAX || !USERNAME_RE.test(n)) return 'acct.err.badUsername';
  return null;
}
export function passwordProblem(password) {
  return String(password || '').length < PASSWORD_MIN ? 'acct.err.weakPassword' : null;
}

export const usernameToEmail = (name) => `${normalizeUsername(name)}@${ACCOUNT_EMAIL_DOMAIN}`;
export function emailToUsername(email) {
  const m = /^([^@]+)@(.+)$/.exec(String(email || ''));
  return m && m[2] === ACCOUNT_EMAIL_DOMAIN ? m[1] : null;
}

/** An Error carrying a code, like Firebase's own. */
export function codeError(code, cause) {
  const e = new Error(code);
  e.code = code;
  if (cause) e.cause = cause;
  return e;
}

const ERROR_KEYS = {
  'auth/invalid-credential': 'acct.err.wrong',
  'auth/invalid-login-credentials': 'acct.err.wrong',
  'auth/wrong-password': 'acct.err.wrong',
  'auth/user-not-found': 'acct.err.wrong',
  'auth/invalid-email': 'acct.err.badUsername',
  'auth/email-already-in-use': 'acct.err.taken',
  'auth/credential-already-in-use': 'acct.err.taken',
  'auth/weak-password': 'acct.err.weakPassword',
  'auth/password-does-not-meet-requirements': 'acct.err.weakPassword',
  'auth/too-many-requests': 'acct.err.tooMany',
  'auth/network-request-failed': 'acct.err.network',
  network: 'acct.err.network',
  unavailable: 'acct.err.network',
  'auth/popup-closed-by-user': 'acct.err.closed',
  'auth/cancelled-popup-request': 'acct.err.closed',
  'auth/user-cancelled': 'acct.err.closed',
  cancelled: 'acct.err.closed',
  denied: 'acct.err.closed',
  'auth/popup-blocked': 'acct.err.popup',
  timeout: 'acct.err.timeout',
  'auth/operation-not-allowed': 'acct.err.disabled',
  'auth/admin-restricted-operation': 'acct.err.disabled',
  'auth/unauthorized-domain': 'acct.err.disabled',
  'auth/invalid-api-key': 'acct.err.disabled',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.': 'acct.err.disabled',
  'auth/configuration-not-found': 'acct.err.disabled',
  'auth/invalid-oauth-client-id': 'acct.err.disabled',
  'not-configured': 'acct.err.disabled',
  'auth/user-disabled': 'acct.err.userDisabled',
  'permission-denied': 'acct.err.cloud',
  unauthenticated: 'acct.err.cloud',
  'no-database': 'acct.err.cloud',
  'resource-exhausted': 'acct.err.cloud',
  cloud: 'acct.err.cloud',
  'acct.err.badUsername': 'acct.err.badUsername',
  'acct.err.weakPassword': 'acct.err.weakPassword',
  'acct.err.mismatch': 'acct.err.mismatch',
};

/** Translation key for a sign-in or sync failure. */
export function errorKey(err) {
  const code = String(err?.code || err?.message || '');
  return ERROR_KEYS[code] || ERROR_KEYS[code.toLowerCase()] || 'acct.err.unknown';
}
