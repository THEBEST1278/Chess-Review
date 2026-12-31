/** Which part of a game to show, and how fast. */
import type { Classification, Color } from './types';

export interface Clip {
  /** From the position after this many half-moves... */
  from: number;
  /** ...to the one after this many. */
  to: number;
  /** The move it is about (1 is the first), if there is one. */
  star?: number;
}

const BEFORE = 4;
const AFTER = 4;
const ENDING = 10;

/** The best move of the game with what led to it and what came of it; without one, how the game ended. */
export function highlight(length: number, moves: ({ classification: Classification } | null | undefined)[], colorOf: (i: number) => Color, you?: Color): Clip {
  for (const c of ['brilliant', 'great'] as const) {
    for (let i = length - 1; i >= 0; i--) {
      if (moves[i]?.classification !== c || (you && colorOf(i) !== you)) continue;
      return { from: Math.max(0, i - BEFORE), to: Math.min(length, i + 1 + AFTER), star: i + 1 };
    }
  }
  return { from: Math.max(0, length - ENDING), to: length };
}

/** Long games go faster, to stay under a minute. */
export const moveMs = (moves: number): number => Math.round(Math.max(260, Math.min(1000, 45_000 / Math.max(1, moves))));
