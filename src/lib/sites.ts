/** The chess sites games can be loaded from, behind one interface. */
import { fetchArchives, fetchMonth, monthLabel } from './chesscom';
import type { SiteGame } from './games';
import { fetchLichessGames, LICHESS } from './lichess';

export type SiteId = 'chesscom' | 'lichess';

export interface Page {
  games: SiteGame[];
  /** Variant games left out of `games`. */
  variants: number;
  /** How far back the games go now ("October 2026"). */
  since: string;
  next: More | null;
}

/** Older games that can still be loaded. */
export interface More {
  /** What the button says. */
  label: string;
  load: (signal: AbortSignal) => Promise<Page>;
}

export interface Site {
  id: SiteId;
  name: string;
  /** Storage key of the last username looked up. */
  userKey: string;
  url: string;
  /** The first (newest) games of a player; null if there are none. */
  start: (username: string, signal: AbortSignal) => Promise<More | null>;
}

/** Chess.com files games by month. */
function month(archives: string[], i: number): More | null {
  const url = archives[i];
  if (!url) return null;
  return {
    label: `Load older · ${monthLabel(url)}`,
    load: async (signal) => {
      const all = await fetchMonth(url, signal);
      const games = all.filter((g) => g.rules === 'chess');
      return { games, variants: all.length - games.length, since: monthLabel(url), next: month(archives, i + 1) };
    },
  };
}

function lichessPage(username: string, until?: number): More {
  return {
    label: 'Load older games',
    load: async (signal) => {
      const page = await fetchLichessGames(username, until, signal);
      const oldest = page.games[page.games.length - 1];
      return {
        games: page.games,
        variants: 0,
        since: oldest ? new Date(oldest.endTime * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }) : '',
        next: page.until ? lichessPage(username, page.until) : null,
      };
    },
  };
}

export const SITES: Record<SiteId, Site> = {
  chesscom: {
    id: 'chesscom',
    name: 'Chess.com',
    userKey: 'lastUsername',
    url: 'https://www.chess.com/',
    start: async (username, signal) => month(await fetchArchives(username, signal), 0),
  },
  lichess: {
    id: 'lichess',
    name: 'Lichess',
    userKey: 'lastLichessUsername',
    url: `${LICHESS}/`,
    start: async (username) => lichessPage(username),
  },
};

/** The site a game's link belongs to. */
export const siteOfUrl = (url: string | undefined): Site | undefined => Object.values(SITES).find((s) => url?.startsWith(s.url));
