import type { Puzzle } from './puzzles';

/** Puzzle rush: as many as you can against the clock. */
export const RUSH_MS = 3 * 60_000;
export const RUSH_LIVES = 3;
const FIRST = 500;
const STEP = 55;
const HARDEST = 2700;
const CHOICE = 120;

/** The next one: a little harder with each puzzle solved, and never the same one twice. */
export function pickRush(all: Puzzle[], solved: number, used: Set<string>, rng: () => number): Puzzle {
  const target = Math.min(HARDEST, FIRST + STEP * solved);
  const near = all
    .filter((p) => !used.has(p.id))
    .sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target))
    .slice(0, CHOICE);
  return near[Math.floor(rng() * near.length)];
}

export interface RushRecord {
  best: number;
  runs: number;
}
export function readRush(raw: unknown): RushRecord {
  const r = raw as RushRecord | null;
  return r && Number.isFinite(r.best) && Number.isFinite(r.runs) ? { best: r.best, runs: r.runs } : { best: 0, runs: 0 };
}

/** 2:05 */
export function clockText(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
