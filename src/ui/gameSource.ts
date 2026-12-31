import { formatTimeControl, playerColor, type SiteGame } from '../lib/games';
import { botLevel } from '../config/play';
import { personaById } from '../config/personas';
import { gameFingerprint, parseGame } from '../lib/pgn';
import { botName, buildFriendPgn, buildPlayPgn, type PlayResult } from '../lib/play';
import type { Color } from '../lib/types';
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

interface Played {
  moves: string[];
  result: PlayResult | null;
  startedAt: number;
}
const dayOf = (at: number) => new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

/** A game against Stockfish or a character. */
export function playedSource(g: Played & { color: Color; level: number; persona?: string }): GameSource {
  const level = botLevel(g.level);
  const persona = personaById(g.persona);
  const pgn = buildPlayPgn({ moves: g.moves, userColor: g.color, level, persona: persona?.name, result: g.result, date: new Date(g.startedAt) });
  const bot = persona?.name ?? botName(level);
  return {
    id: gameFingerprint(parseGame(pgn)),
    pgn,
    white: { name: g.color === 'w' ? 'You' : bot },
    black: { name: g.color === 'b' ? 'You' : bot },
    userColor: g.color,
    playedAt: g.startedAt,
    subtitle: persona ? `vs ${persona.name} (${persona.title}) · ${dayOf(g.startedAt)}` : `vs Stockfish · Level ${level.level} (${level.name}) · ${dayOf(g.startedAt)}`,
  };
}

/** A game between two people on this device. */
export function friendSource(g: Played & { names: Record<Color, string> }): GameSource {
  const pgn = buildFriendPgn({ moves: g.moves, names: g.names, result: g.result, date: new Date(g.startedAt) });
  return { id: gameFingerprint(parseGame(pgn)), pgn, white: { name: g.names.w }, black: { name: g.names.b }, playedAt: g.startedAt, subtitle: `In person · ${dayOf(g.startedAt)}` };
}
