/**
 * Lichess games of a player, over the public API (no login).
 *
 *   GET /api/games/user/{username} -> one JSON object per line, newest first
 *   (https://lichess.org/api#tag/Games/operation/apiGamesUser)
 * Everything is parsed defensively; unknown or malformed entries are dropped.
 * Lichess sends about 25 games a second and asks for one request at a time.
 */
import { normalizeUsername, SiteError, type GameSide, type SiteGame, type TimeClass } from './games';
import { readHistory, type History } from './ratings';
import type { Color } from './types';

export const LICHESS = 'https://lichess.org';
/** The fewest games Lichess sends at a time. */
export const LICHESS_PAGE = 50;
/** The address of a game, written the way Lichess does in its PGNs. */
export const gameUrl = (id: string) => `${LICHESS}/game/${id}`;

/** The speeds of normal chess. Asking for these leaves the variants out. */
const TIME_CLASS: Record<string, TimeClass> = {
  ultraBullet: 'bullet',
  bullet: 'bullet',
  blitz: 'blitz',
  rapid: 'rapid',
  classical: 'classical',
  correspondence: 'daily',
};

type Json = Record<string, unknown>;

function parseSide(x: unknown, result: string): GameSide {
  const p = (x ?? {}) as { user?: { name?: unknown }; aiLevel?: unknown; rating?: unknown; ratingDiff?: unknown };
  const name = p.user?.name;
  return {
    username: typeof name === 'string' ? name : typeof p.aiLevel === 'number' ? `Stockfish level ${p.aiLevel}` : 'Anonymous',
    rating: typeof p.rating === 'number' ? p.rating : 0,
    ...(typeof p.ratingDiff === 'number' && { ratingDiff: p.ratingDiff }),
    result,
  };
}

function timeControl(g: Json): string {
  const clock = g.clock as { initial?: unknown; increment?: unknown } | undefined;
  if (typeof clock?.initial === 'number') return clock.increment ? `${clock.initial}+${clock.increment}` : `${clock.initial}`;
  return typeof g.daysPerTurn === 'number' ? `1/${g.daysPerTurn * 86400}` : 'No clock';
}

export function parseLichessGame(g: Json): SiteGame | null {
  // Games that were called off before a move have nothing to review.
  if (typeof g?.id !== 'string' || typeof g.pgn !== 'string' || !g.pgn || !g.moves) return null;
  if (g.variant !== 'standard' && g.variant !== 'fromPosition') return null;
  const players = g.players as { white?: unknown; black?: unknown } | undefined;
  const resultOf = (side: string) => (g.winner === side ? 'win' : g.winner ? 'lose' : 'agreed');
  const ended = typeof g.lastMoveAt === 'number' ? g.lastMoveAt : Number(g.createdAt) || 0;
  return {
    url: gameUrl(g.id),
    pgn: g.pgn,
    timeControl: timeControl(g),
    timeClass: TIME_CLASS[String(g.speed)] ?? 'rapid',
    endTime: Math.floor(ended / 1000),
    rated: g.rated === true,
    rules: 'chess',
    white: parseSide(players?.white, resultOf('white')),
    black: parseSide(players?.black, resultOf('black')),
  };
}

export interface LichessPage {
  games: SiteGame[];
  /** Ask for games up to this moment to get the next page; null when there are no more. */
  until: number | null;
}

export function parseLichessPage(text: string, size = LICHESS_PAGE): LichessPage {
  const raw = text
    .split('\n')
    .filter((line) => line.trim())
    .flatMap((line): Json[] => {
      try {
        return [JSON.parse(line) as Json];
      } catch {
        return [];
      }
    });
  if (text.trim() && !raw.length) throw new SiteError('Lichess sent a response that could not be read.');
  const oldest = Math.min(...raw.map((g) => Number(g?.createdAt)).filter((t) => t > 0));
  return {
    games: raw.map(parseLichessGame).filter((g): g is SiteGame => !!g),
    until: raw.length >= size && Number.isFinite(oldest) ? oldest - 1 : null,
  };
}

async function getText(path: string, accept: string, notFound: string, signal?: AbortSignal): Promise<string> {
  let res: Response;
  let text: string;
  try {
    res = await fetch(LICHESS + path, { signal, headers: { Accept: accept } });
    text = res.ok ? await res.text() : '';
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new SiteError("Couldn't reach Lichess. Check your connection (or a browser extension blocking lichess.org).");
  }
  if (res.status === 404) throw new SiteError(notFound, 404);
  if (res.status === 429) throw new SiteError('Lichess is limiting requests. Wait a minute and try again.', 429);
  if (!res.ok) throw new SiteError(`Lichess returned an error (${res.status}).`, res.status);
  return text;
}

/** One page of a player's normal games, newest first. */
export async function fetchLichessGames(username: string, until?: number, signal?: AbortSignal): Promise<LichessPage> {
  const query = new URLSearchParams({
    max: String(LICHESS_PAGE),
    perfType: Object.keys(TIME_CLASS).join(','),
    pgnInJson: 'true',
    clocks: 'true',
  });
  if (until) query.set('until', String(until));
  return parseLichessPage(await getText(`/api/games/user/${encodeURIComponent(normalizeUsername(username))}?${query}`, 'application/x-ndjson', `No Lichess player named "${username.trim()}".`, signal));
}

/** One finished game. */
export async function fetchLichessGame(id: string): Promise<SiteGame> {
  const text = await getText(`/game/export/${encodeURIComponent(id)}?pgnInJson=true&clocks=true`, 'application/json', 'Lichess does not know this game.');
  const game = parseLichessPage(text).games[0];
  if (!game) throw new SiteError('This game can’t be reviewed.');
  return game;
}

/** What a rated game did to both ratings, or null if Lichess doesn't say (yet). */
export function ratingChange(text: string): Record<Color, number> | null {
  try {
    const { players } = JSON.parse(text) as { players?: Record<string, { ratingDiff?: unknown } | undefined> };
    const [w, b] = [players?.white?.ratingDiff, players?.black?.ratingDiff];
    return typeof w === 'number' && typeof b === 'number' ? { w, b } : null;
  } catch {
    return null;
  }
}

export const fetchRatingChange = async (id: string, signal: AbortSignal): Promise<Record<Color, number> | null> =>
  ratingChange(await getText(`/game/export/${encodeURIComponent(id)}?moves=false&clocks=false&evals=false&opening=false`, 'application/json', 'Lichess does not know this game.', signal));

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '±0');

const RECENT_GAMES = 8;
/** The last rated games of a player, with what each did to the rating. */
export async function fetchRecentRated(username: string, signal: AbortSignal): Promise<SiteGame[]> {
  const query = new URLSearchParams({ max: String(RECENT_GAMES), rated: 'true', perfType: 'bullet,blitz,rapid,classical', pgnInJson: 'true', clocks: 'true' });
  return parseLichessPage(await getText(`/api/games/user/${encodeURIComponent(username)}?${query}`, 'application/x-ndjson', 'Lichess does not know this player.', signal)).games;
}

export const fetchRatingHistory = async (username: string, signal: AbortSignal): Promise<History> =>
  readHistory(await getText(`/api/user/${encodeURIComponent(username)}/rating-history`, 'application/json', 'Lichess does not know this player.', signal));
