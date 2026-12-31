/**
 * Keeps a copy of Ply on the device, so it opens and plays without internet.
 * The build (scripts/offline-plugin.ts) fills in FILES: every file of the site and its SHA-256.
 *
 * - The page itself comes from the network when there is one, so a refresh always gets the newest version.
 * - Everything else comes from the copy, and from the network if it isn't in there.
 * - Other sites (Chess.com, Lichess) are never touched.
 */
const FILES = {};
const VERSION = 'dev';
const PREFIX = 'ply-';
const CACHE = PREFIX + VERSION;
const PAGE = 'index.html';
const PAGE_WAIT_MS = 4000;

const urlOf = (path) => new URL(path, self.registration.scope).href;
const hex = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

/** The file as built, from the previous copy if it hasn't changed. Anything else is an error. */
async function fetchFile(path, hash) {
  const url = urlOf(path);
  const check = async (response) => {
    if (!response || !response.ok) return null;
    const body = await response.arrayBuffer();
    if (hex(await crypto.subtle.digest('SHA-256', body)) !== hash) return null;
    return new Response(body, { headers: { 'Content-Type': response.headers.get('Content-Type') ?? '', 'Content-Length': String(body.byteLength) } });
  };
  // Right after an update the host may still hand out the old file: this version then isn't installed, and the next visit tries again.
  const file = (await check(await caches.match(url))) ?? (await check(await fetch(url, { cache: 'no-cache' })));
  if (!file) throw new Error(`${path} is not the file this version needs`);
  return file;
}

async function install() {
  const cache = await caches.open(CACHE);
  const todo = Object.entries(FILES);
  const work = async () => {
    for (let next; (next = todo.shift()); ) await cache.put(urlOf(next[0]), await fetchFile(...next));
  };
  try {
    await Promise.all([1, 2, 3, 4].map(work));
  } catch (error) {
    todo.length = 0;
    await caches.delete(CACHE);
    throw error;
  }
  await self.skipWaiting();
}

/** The copy before this one stays: a tab that is still open may need its files. */
async function activate() {
  const old = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE);
  await Promise.all(old.slice(0, -1).map((k) => caches.delete(k)));
  await self.clients.claim();
}

const saved = async (url) => (await (await caches.open(CACHE)).match(url)) ?? caches.match(url);

async function page(request) {
  const copy = () => saved(urlOf(PAGE));
  try {
    const response = await fetch(request.url, { cache: 'no-cache', signal: AbortSignal.timeout(PAGE_WAIT_MS) });
    if (response.ok && !response.redirected) return response;
    return (await copy()) ?? fetch(request);
  } catch {
    return (await copy()) ?? Response.error();
  }
}

self.addEventListener('install', (e) => e.waitUntil(install()));
self.addEventListener('activate', (e) => e.waitUntil(activate()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || !url.href.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') return e.respondWith(page(request));
  e.respondWith(saved(url.origin + url.pathname).then((copy) => copy ?? fetch(request)));
});
