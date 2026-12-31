import { formatTimeControl, playerColor, type SiteGame } from '../lib/games';
import type { GameSource } from './Review';

export function sourceFromSite(g: SiteGame, username: string): GameSource {
  const date = new Date(g.endTime * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  return {
    id: g.url,
    url: g.url,
    pgn: g.pgn,
    white: { name: g.white.username, rating: g.white.rating },
    black: { name: g.black.username, rating: g.black.rating },
    playedAt: g.endTime * 1000,
    userColor: playerColor(g, username) ?? undefined,
    subtitle: `${g.timeClass[0].toUpperCase() + g.timeClass.slice(1)} · ${formatTimeControl(g.timeControl)} · ${date}${g.rated ? '' : ' · unrated'}`,
  };
}
