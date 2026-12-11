// "Continue with Google" in the desktop game. A Google sign-in page can't hand its result back to the game
// window, so the game opens it in the player's own browser and listens on this computer only (127.0.0.1, a
// free port) for Google to send the browser back with a one-time code. The code is then exchanged for the
// player's Google ID token, which signs them into Firebase in the game window.
// Protections: a random `state` (the answer must belong to this request) and PKCE (the code is useless
// without the verifier that never leaves this process). Google treats a desktop app's client secret as
// public; it still has to be sent with the exchange.
const http = require('http');
const crypto = require('crypto');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

const base64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** RFC 7636: the challenge is the SHA-256 of the verifier, base64url without padding. */
function challengeFor(verifier) {
  return base64url(crypto.createHash('sha256').update(verifier).digest());
}
function pkcePair() {
  const verifier = base64url(crypto.randomBytes(48));
  return { verifier, challenge: challengeFor(verifier) };
}

function authUrl({ clientId, redirectUri, challenge, state, authBase = AUTH_URL }) {
  const q = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state,
    prompt: 'select_account',
  });
  return `${authBase}?${q}`;
}

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function page(text) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Make A Business</title></head>
<body style="margin:0;height:100vh;display:grid;place-items:center;background:#eef0ec;color:#1b1f23;font:500 17px/1.45 'Segoe UI',system-ui,sans-serif">
<p style="max-width:28em;padding:0 24px;text-align:center">${escapeHtml(text)}</p></body></html>`;
}

const fail = (code) => Object.assign(new Error(code), { code });

/**
 * Runs the whole sign-in. Resolves { idToken, accessToken } or rejects with an Error whose code is
 * 'cancelled', 'timeout', 'denied', 'state', 'exchange' or 'network'.
 * openExternal(url) opens the browser; signal (AbortSignal) cancels.
 */
function googleSignIn({ clientId, clientSecret, openExternal, signal, timeoutMs = 180000, text = {}, fetchImpl = (...a) => fetch(...a), tokenUrl = TOKEN_URL, authBase = AUTH_URL, onListening = null }) {
  return new Promise((resolve, reject) => {
    const { verifier, challenge } = pkcePair();
    const state = base64url(crypto.randomBytes(24));
    let redirectUri = '';
    let settled = false;
    let timer = null;

    let handled = false;
    const okText = text.ok || 'Signed in. You can close this tab and go back to the game.';
    const failText = text.fail || 'Sign-in failed. Go back to the game and try again.';

    const server = http.createServer(async (req, res) => {
      const send = (status, msg) => new Promise((done) => {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' });
        res.end(page(msg), done);
      });
      const url = new URL(req.url, 'http://127.0.0.1');
      const p = url.searchParams;
      if (req.method !== 'GET' || url.pathname !== '/' || (!p.has('code') && !p.has('error'))) { res.writeHead(404, { Connection: 'close' }).end(); return; }
      // not the answer to this request (or a repeat): ignore it and keep waiting for the real one
      if (p.get('state') !== state || handled || settled) { await send(400, failText); return; }
      handled = true;
      const code = p.get('code');
      if (!code || p.has('error')) {
        await send(200, failText);
        finish(fail(p.get('error') === 'access_denied' ? 'denied' : 'exchange'));
        return;
      }
      try {
        const tokens = await exchange(code);
        await send(200, okText);
        finish(null, tokens);
      } catch (e) {
        await send(200, failText);
        finish(e);
      }
    });

    async function exchange(code) {
      let r;
      try {
        r = await fetchImpl(tokenUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri,
            grant_type: 'authorization_code', code_verifier: verifier,
          }).toString(),
        });
      } catch {
        throw fail('network');
      }
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.id_token) throw fail('exchange');
      return { idToken: j.id_token, accessToken: j.access_token || null };
    }

    function finish(err, tokens) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
      server.close();
      server.closeAllConnections?.();
      if (err) reject(err); else resolve(tokens);
    }
    const onAbort = () => finish(fail('cancelled'));
    if (signal?.aborted) { reject(fail('cancelled')); return; }
    signal?.addEventListener?.('abort', onAbort);

    server.on('error', () => finish(fail('network')));
    server.listen(0, '127.0.0.1', () => {
      if (settled) return;
      redirectUri = `http://127.0.0.1:${server.address().port}`;
      timer = setTimeout(() => finish(fail('timeout')), timeoutMs);
      const url = authUrl({ clientId, redirectUri, challenge, state, authBase });
      onListening?.({ url, redirectUri, state });
      Promise.resolve(openExternal(url)).catch(() => finish(fail('network')));
    });
  });
}

module.exports = { googleSignIn, authUrl, challengeFor, pkcePair, base64url };
