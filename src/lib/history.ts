/** Games played in Ply: against Stockfish, the characters, or a friend on the same device. */
import type { PlayResult } from './play';
import type { Color } from './types';

export interface PastGame {
  /** One for each game: kept again, it replaces itself. */
  id: string;
  /** When it was started (ms). */
  at: number;
  /** As e2e4, separated by spaces. */
  moves: string;
  /** Null for a game that was left unfinished. */
  result: PlayResult | null;
  /** On the clock; missing without one. */
  minutes?: number;
  /** Against the computer: your color, its level, and its character if it had one. */
  bot?: { color: Color; level: number; persona?: string; tookBack?: boolean; hinted?: boolean };
  /** Two people. */
  names?: Record<Color, string>;
}

export const HISTORY_LIMIT = 500;
/** Games dropped before this many half-moves are not worth keeping. */
const ENOUGH_PLIES = 10;

const count = (moves: string) => (moves ? moves.split(' ').length : 0);
export const fullMoves = (g: PastGame): number => Math.ceil(count(g.moves) / 2);
export const worthKeeping = (g: PastGame): boolean => count(g.moves) >= (g.result ? 2 : ENOUGH_PLIES);

/** Newest first. */
export const addPast = (all: PastGame[], game: PastGame): PastGame[] => [game, ...all.filter((g) => g.id !== game.id)].sort((a, b) => b.at - a.at).slice(0, HISTORY_LIMIT);

const MOVES = /^[a-h][1-8][a-h][1-8][qrbn]?( [a-h][1-8][a-h][1-8][qrbn]?)*$/;
const isColor = (c: unknown): c is Color => c === 'w' || c === 'b';
const isResult = (r: PlayResult | null) => r === null || (!!r && typeof r === 'object' && ['1-0', '0-1', '1/2-1/2'].includes(r.result) && (r.winner === null || isColor(r.winner)) && typeof r.reason === 'string');

export function readPast(raw: unknown): PastGame[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (g): g is PastGame =>
      !!g &&
      typeof g.id === 'string' &&
      Number.isFinite(g.at) &&
      typeof g.moves === 'string' &&
      MOVES.test(g.moves) &&
      isResult(g.result) &&
      (g.bot ? isColor(g.bot.color) && Number.isFinite(g.bot.level) : typeof g.names?.w === 'string' && typeof g.names.b === 'string'),
  );
}

/** Who it was against. Two friends are the same pair whoever had White. */
export function rivalKey(g: PastGame): string {
  if (g.bot) return g.bot.persona ? `persona:${g.bot.persona}` : `level:${g.bot.level}`;
  return `friend:${[g.names!.w, g.names!.b].map((n) => n.trim().toLowerCase()).sort().join('\n')}`;
}

export interface PastRecord {
  won: number;
  drawn: number;
  lost: number;
}
/** Your record against the computer (games between two people have no "you"). */
export function recordOf(games: PastGame[]): PastRecord {
  const record = { won: 0, drawn: 0, lost: 0 };
  for (const { bot, result } of games) if (bot && result) record[result.winner === null ? 'drawn' : result.winner === bot.color ? 'won' : 'lost']++;
  return record;
}

/** Between two friends: wins for each, by name, and draws. */
export function pairRecord(games: PastGame[]): { wins: [string, number][]; drawn: number } {
  const wins = new Map<string, [string, number]>();
  let drawn = 0;
  for (const { names, result } of games) {
    if (!names) continue;
    for (const c of ['w', 'b'] as const) {
      const key = names[c].trim().toLowerCase();
      const entry = wins.get(key) ?? [names[c], 0];
      if (result?.winner === c) entry[1]++;
      wins.set(key, entry);
    }
    if (result && result.winner === null) drawn++;
  }
  return { wins: [...wins.values()].sort((a, b) => b[1] - a[1]), drawn };
}
