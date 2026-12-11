import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import http from 'http';
const require = createRequire(import.meta.url);
const { googleSignIn, authUrl, challengeFor, pkcePair } = require('../electron/oauth.cjs');

/** What the player's browser does when Google sends it back to the game. */
function browserVisit(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (c) => { body += c; });
      res.on('end', () => resolve({ status: res.statusCode, body }));
    }).on('error', reject);
  });
}

function tokenEndpoint(reply = () => ({ status: 200, json: { id_token: 'ID.TOKEN', access_token: 'AT' } })) {
  const calls = [];
  const fn = async (url, init) => {
    const form = Object.fromEntries(new URLSearchParams(init.body));
    calls.push({ url, form });
    const r = reply(form);
    return { ok: r.status === 200, status: r.status, json: async () => r.json };
  };
  fn.calls = calls;
  return fn;
}

const TEXT = { ok: 'Fatto, torna al gioco.', fail: 'Non riuscito.' };

describe('Google sign-in for the desktop game', () => {
  it('uses the PKCE challenge from RFC 7636', () => {
    expect(challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    const { verifier, challenge } = pkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(challengeFor(verifier)).toBe(challenge);
  });

  it('asks Google for a code with S256 and the loopback address', () => {
    const u = new URL(authUrl({ clientId: 'abc.apps.googleusercontent.com', redirectUri: 'http://127.0.0.1:5555', challenge: 'CH', state: 'ST' }));
    expect(u.origin + u.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(u.searchParams)).toMatchObject({
      client_id: 'abc.apps.googleusercontent.com', redirect_uri: 'http://127.0.0.1:5555', response_type: 'code',
      scope: 'openid email profile', code_challenge: 'CH', code_challenge_method: 'S256', state: 'ST',
    });
  });

  it('receives the code on this computer, ignores answers to other requests and returns the ID token', async () => {
    const fetchImpl = tokenEndpoint();
    const pages = [];
    let browser;
    const result = await googleSignIn({
      clientId: 'abc.apps.googleusercontent.com',
      clientSecret: 'shh',
      text: TEXT,
      fetchImpl,
      openExternal: (url) => {
        browser = (async () => {
          const q = new URL(url).searchParams;
          const back = q.get('redirect_uri');
          expect(back).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
          fetchImpl.challenge = q.get('code_challenge');
          pages.push(await browserVisit(`${back}/favicon.ico`));
          pages.push(await browserVisit(`${back}/?code=FORGED&state=wrong`));
          pages.push(await browserVisit(`${back}/?code=THE-CODE&state=${encodeURIComponent(q.get('state'))}&scope=openid`));
        })();
      },
    });
    await browser;
    expect(result).toEqual({ idToken: 'ID.TOKEN', accessToken: 'AT' });
    expect(pages.map((p) => p.status)).toEqual([404, 400, 200]);
    expect(pages[2].body).toContain('Fatto, torna al gioco.');
    expect(fetchImpl.calls).toHaveLength(1);
    const { url, form } = fetchImpl.calls[0];
    expect(url).toBe('https://oauth2.googleapis.com/token');
    expect(form).toMatchObject({ code: 'THE-CODE', client_id: 'abc.apps.googleusercontent.com', client_secret: 'shh', grant_type: 'authorization_code' });
    expect(form.redirect_uri).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(challengeFor(form.code_verifier)).toBe(fetchImpl.challenge);
  });

  it('reports a refusal, a failed exchange, a cancel and a timeout', async () => {
    const visitWith = (query) => async (url) => {
      const q = new URL(url).searchParams;
      await browserVisit(`${q.get('redirect_uri')}/?${query}&state=${encodeURIComponent(q.get('state'))}`);
    };
    await expect(googleSignIn({ clientId: 'a', clientSecret: 'b', text: TEXT, fetchImpl: tokenEndpoint(), openExternal: visitWith('error=access_denied') }))
      .rejects.toMatchObject({ code: 'denied' });

    let failPage = null;
    await expect(googleSignIn({
      clientId: 'a', clientSecret: 'b', text: TEXT,
      fetchImpl: tokenEndpoint(() => ({ status: 400, json: { error: 'invalid_grant' } })),
      openExternal: (url) => {
        const q = new URL(url).searchParams;
        failPage = browserVisit(`${q.get('redirect_uri')}/?code=X&state=${encodeURIComponent(q.get('state'))}`);
      },
    })).rejects.toMatchObject({ code: 'exchange' });
    expect((await failPage).body).toContain('Non riuscito.');

    const ctrl = new AbortController();
    await expect(googleSignIn({ clientId: 'a', clientSecret: 'b', signal: ctrl.signal, openExternal: () => setTimeout(() => ctrl.abort(), 20) }))
      .rejects.toMatchObject({ code: 'cancelled' });

    await expect(googleSignIn({ clientId: 'a', clientSecret: 'b', timeoutMs: 40, openExternal: () => {} }))
      .rejects.toMatchObject({ code: 'timeout' });
  });
});
