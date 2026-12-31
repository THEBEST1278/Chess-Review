/**
 * Chess.com Published-Data API client (no auth).
 *
 * Shapes follow the documented API (https://www.chess.com/news/view/published-data-api):
 *   GET /pub/player/{username}/games/archives -> { archives: string[] }  (oldest first)
 *   GET {archive url}                         -> { games: Game[] }       (ascending end_time)
 * Everything is parsed defensively; unknown or malformed entries are dropped.
 * Chess.com asks clients to make requests serially, so callers fetch one month at a time.
 */

import { normalizeUsername, SiteError, type GameSide, type SiteGame, type TimeClass } from './games';

const API = 'https://api.chess.com/pub';
async function getJson(url: string, signal?: AbortSignal, notFound?: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new SiteError("Couldn't reach Chess.com. Check your connection (or a browser extension blocking api.chess.com).");
  }
  if (res.status === 404) throw new SiteError(notFound ?? 'Not found on Chess.com.', 404);
  if (res.status === 429) throw new SiteError('Chess.com is rate limiting requests. Wait a few seconds and try again.', 429);
  if (!res.ok) throw new SiteError(`Chess.com returned an error (${res.status}).`, res.status);
  try {
    return await res.json();
  } catch {
    throw new SiteError('Chess.com sent a response that could not be read.');
  }
}

/** Monthly archive URLs, most recent first. */
export async function fetchArchives(username: string, signal?: AbortSignal): Promise<string[]> {
  const u = normalizeUsername(username);
  const data = (await getJson(
    `${API}/player/${encodeURIComponent(u)}/games/archives`,
    signal,
    `No Chess.com player named "${username.trim()}".`,
  )) as { archives?: unknown };
  if (!Array.isArray(data?.archives)) throw new SiteError('Unexpected response from Chess.com (no archives list).');
  return data.archives.filter((a): a is string => typeof a === 'string' && a.startsWith('https://')).reverse();
}

function parseSide(x: unknown): GameSide | null {
  const s = x as Partial<Record<keyof GameSide, unknown>> | null;
  if (!s || typeof s.username !== 'string') return null;
  return {
    username: s.username,
    rating: typeof s.rating === 'number' ? s.rating : 0,
    result: typeof s.result === 'string' ? s.result : '',
  };
}

const TIME_CLASSES: TimeClass[] = ['bullet', 'blitz', 'rapid', 'daily'];

export function parseGames(data: unknown): SiteGame[] {
  const raw = (data as { games?: unknown })?.games;
  if (!Array.isArray(raw)) throw new SiteError('Unexpected response from Chess.com (no games list).');
  const games: SiteGame[] = [];
  for (const g of raw as Record<string, unknown>[]) {
    const white = parseSide(g?.white);
    const black = parseSide(g?.black);
    if (!white || !black || typeof g.pgn !== 'string' || !g.pgn || typeof g.url !== 'string') continue;
    const tc = String(g.time_class ?? '');
    games.push({
      url: g.url,
      pgn: g.pgn,
      timeControl: String(g.time_control ?? ''),
      timeClass: (TIME_CLASSES as string[]).includes(tc) ? (tc as TimeClass) : 'rapid',
      endTime: typeof g.end_time === 'number' ? g.end_time : 0,
      rated: g.rated === true,
      rules: typeof g.rules === 'string' ? g.rules : 'chess',
      white,
      black,
    });
  }
  return games.sort((a, b) => b.endTime - a.endTime);
}

/** Games of one monthly archive, most recent first. */
export async function fetchMonth(archiveUrl: string, signal?: AbortSignal): Promise<SiteGame[]> {
  if (!archiveUrl.startsWith(API + '/')) throw new SiteError('Refusing to fetch a non-Chess.com URL.');
  return parseGames(await getJson(archiveUrl, signal));
}

/** "October 2026" from .../games/2026/10 */
export function monthLabel(archiveUrl: string): string {
  const m = archiveUrl.match(/\/(\d{4})\/(\d{2})\/?$/);
  if (!m) return archiveUrl;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)).toLocaleString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
