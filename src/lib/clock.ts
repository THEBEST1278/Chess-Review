/** Clocks for games on this device. */
import type { Style } from '../config/personas';
import type { PlayResult } from './play';
import type { Color } from './types';

/** Minutes for each side; 0 is no clock. */
export const CLOCKS = [0, 3, 5, 10];
export interface GameClock {
  minutes: number;
  /** Milliseconds each side has left. */
  left: Record<Color, number>;
}

export const newClock = (minutes: number): GameClock | undefined => (CLOCKS.includes(minutes) && minutes > 0 ? { minutes, left: { w: minutes * 60_000, b: minutes * 60_000 } } : undefined);
/** The clock of a saved game, if there is a sound one. */
export function readClock(c: GameClock | undefined): GameClock | undefined {
  const fresh = newClock(c?.minutes ?? 0);
  if (!c || !fresh) return undefined;
  const side = (color: Color) => (Number.isFinite(c.left?.[color]) ? Math.max(0, Math.min(fresh.left[color], c.left[color])) : fresh.left[color]);
  return { minutes: c.minutes, left: { w: side('w'), b: side('b') } };
}

/** Enough to win on time with: more than a king, or a king and one knight or bishop. */
export function canWin(fen: string, color: Color): boolean {
  const own = [...fen.split(' ')[0]].filter((c) => /[a-z]/i.test(c) && (color === 'w') === (c === c.toUpperCase())).map((c) => c.toLowerCase());
  const rest = own.filter((c) => c !== 'k');
  return rest.length > 1 || rest.some((c) => c === 'p' || c === 'r' || c === 'q');
}

export function timeoutResult(fen: string, loser: Color): PlayResult {
  const winner = loser === 'w' ? 'b' : 'w';
  if (!canWin(fen, winner)) return { result: '1/2-1/2', winner: null, reason: 'timeout' };
  return { result: winner === 'w' ? '1-0' : '0-1', winner, reason: 'timeout' };
}

/** How long each character takes, compared with the others. */
const PACE: Record<Style, number> = { queen: 0.8, copy: 0.4, greedy: 0.6, pawns: 0.9, attack: 0.35, solid: 2, trade: 1.2, boss: 1 };
const LEVEL_PACE = 0.7;
const LONGEST_THINK = 12_000;

/** How long the bot takes over a move: about a hundredth of its time, less when it is running out or has no choice. */
export function thinkMs(clock: GameClock, color: Color, style: Style | undefined, choices: number, rng: () => number): number {
  const left = clock.left[color];
  const quick = Math.min(450, left / 20);
  if (choices < 2) return quick;
  const usual = clock.minutes * 600 * (style ? PACE[style] : LEVEL_PACE) * (0.4 + 1.2 * rng());
  return Math.max(quick, Math.min(usual, LONGEST_THINK, left / 18));
}
/** The most Stockfish may really use. */
export const searchMs = (left: number): number => Math.round(Math.max(80, Math.min(8000, left / 10)));
