/**
 * Optional "Log in with Lichess", needed only for playing online.
 *
 * OAuth2 authorization code flow with PKCE, which Lichess offers to apps without a server
 * (https://lichess.org/api#section/Introduction/Authentication). The password is only ever
 * typed on lichess.org; Ply gets a token that can play games and nothing else.
 */
import { LICHESS } from './lichess';
import { load, save } from './storage';

const CLIENT_ID = 'ply-chess';
const SCOPE = 'board:play';
const AUTH_KEY = 'lichessAuth';
const PENDING_KEY = 'chess-review:lichessLogin';

export interface LichessUser {
  token: string;
  id: string;
  name: string;
}

/** Kept here too, for browsers that block storage. */
let current: LichessUser | null = null;

export function lichessUser(): LichessUser | null {
  const saved = current ?? load<LichessUser | null>(AUTH_KEY, null);
  return saved && typeof saved.token === 'string' && typeof saved.id === 'string' && typeof saved.name === 'string' ? saved : null;
}

function remember(user: LichessUser | null) {
  current = user;
  save(AUTH_KEY, user);
}

/** Forget the login on this device (when Lichess no longer accepts it). */
export const forgetLogin = () => remember(null);

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export async function challengeOf(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
}

/** Where Lichess sends the player back to: this page, without its hash. */
const redirectUri = () => location.origin + location.pathname;

/** Go to Lichess to log in. */
export async function startLogin(): Promise<void> {
  if (!globalThis.crypto?.subtle) throw new Error('Logging in needs a secure (https) address.');
  const verifier = randomText();
  const state = randomText();
  try {
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state }));
  } catch {
    throw new Error('Your browser is blocking storage, which logging in needs. Try a normal (not private) window.');
  }
  const query = new URLSearchParams({
    response_type: 'code',
    client_id: CLIENT_ID,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await challengeOf(verifier),
    scope: SCOPE,
    state,
  });
  location.assign(`${LICHESS}/oauth?${query}`);
}

/** Is this page load Lichess sending the player back? */
export function isLoginReturn(search = location.search): boolean {
  const q = new URLSearchParams(search);
  return q.has('state') && (q.has('code') || q.has('error'));
}

/** Finish the login after coming back from Lichess. Null if the player said no. */
export async function finishLogin(): Promise<LichessUser | null> {
  const q = new URLSearchParams(location.search);
  // The code works once and should not stay in the address or the history.
  history.replaceState(null, '', location.pathname + location.hash);
  let pending: { verifier?: string; state?: string } | null = null;
  try {
    pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) ?? 'null');
    sessionStorage.removeItem(PENDING_KEY);
  } catch {
    /* handled below */
  }
  // Only accept an answer to a login that was started here.
  if (!pending?.verifier || pending.state !== q.get('state')) throw new Error('That login did not start here. Please try again.');
  const code = q.get('code');
  if (!code) {
    if (q.get('error') === 'access_denied') return null;
    throw new Error('Lichess could not log you in. Please try again.');
  }
  try {
    const res = await fetch(`${LICHESS}/api/token`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: pending.verifier, redirect_uri: redirectUri(), client_id: CLIENT_ID }),
    });
    const { access_token: token } = (await res.json()) as { access_token?: string };
    if (!res.ok || !token) throw new Error();
    const account = await fetch(`${LICHESS}/api/account`, { headers: { Authorization: `Bearer ${token}` } });
    const me = (await account.json()) as { id?: string; username?: string };
    if (!account.ok || !me.id) throw new Error();
    const user = { token, id: me.id, name: me.username ?? me.id };
    remember(user);
    return user;
  } catch {
    throw new Error('Lichess could not finish the login. Please try again.');
  }
}

/** Log out here, and tell Lichess the token is no longer needed. */
export async function logout(): Promise<void> {
  const user = lichessUser();
  forgetLogin();
  if (!user) return;
  try {
    await fetch(`${LICHESS}/api/token`, { method: 'DELETE', headers: { Authorization: `Bearer ${user.token}` } });
  } catch {
    /* offline: the login is gone from this device either way */
  }
}
