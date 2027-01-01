/** A player's Lichess rating over time, ready to draw. No network and no screen in here. */
import type { Rating, Speed } from './online';

export interface Point {
  /** Midnight (UTC) of the day it was reached. */
  at: number;
  rating: number;
}
export type History = Partial<Record<Speed, Point[]>>;

export const SPEEDS: Speed[] = ['bullet', 'blitz', 'rapid', 'classical'];
export const DAY_MS = 86_400_000;

/** Lichess sends [{name: "Blitz", points: [[year, month from 0, day, rating], ...]}, ...], oldest first. */
export function readHistory(text: string): History {
  const out: History = {};
  let all: unknown;
  try {
    all = JSON.parse(text);
  } catch {
    return out;
  }
  if (!Array.isArray(all)) return out;
  for (const entry of all as { name?: unknown; points?: unknown }[]) {
    const speed = SPEEDS.find((s) => s === String(entry?.name).toLowerCase());
    if (!speed || !Array.isArray(entry.points)) continue;
    const points = (entry.points as unknown[]).flatMap((p): Point[] => (Array.isArray(p) && p.length >= 4 && p.every(Number.isFinite) ? [{ at: Date.UTC(p[0], p[1], p[2]), rating: p[3] }] : []));
    if (points.length) out[speed] = points.sort((a, b) => a.at - b.at);
  }
  return out;
}

export type Range = 'month' | 'year' | 'all';
export const RANGE_DAYS: Record<Range, number> = { month: 30, year: 365, all: Infinity };

/** The part of the line in a range. It starts with the rating you came in with, and ends today with the one you have. */
export function inRange(points: Point[], range: Range, today: number, now?: Rating): Point[] {
  const all = now?.games ? [...points.filter((p) => p.at < today), { at: today, rating: now.rating }] : points;
  if (range === 'all') return all;
  const from = today - RANGE_DAYS[range] * DAY_MS;
  const before = all.filter((p) => p.at < from).pop();
  return [...(before ? [{ at: from, rating: before.rating }] : []), ...all.filter((p) => p.at >= from)];
}

/** Ranges that show something different from the next one up. */
export function rangesFor(points: Point[], today: number): Range[] {
  const age = points.length ? (today - points[0].at) / DAY_MS : 0;
  return (['month', 'year', 'all'] as Range[]).filter((r, i, all) => r === 'all' || age > RANGE_DAYS[all[i]]);
}

/** Round numbers to draw lines at, below, between and above the ratings. */
export function ratingTicks(ratings: number[]): number[] {
  const [low, high] = [Math.min(...ratings), Math.max(...ratings)];
  const step = [10, 20, 50, 100, 200, 500].find((s) => Math.ceil(high / s) - Math.floor(low / s) <= 4) ?? 1000;
  const from = Math.floor(low / step) * step;
  const to = Math.max(Math.ceil(high / step) * step, from + step);
  return Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
}
