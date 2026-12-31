import { OPENINGS, type OpeningCourse } from '../config/openings';
import { parseGame, type Ply } from './pgn';
import type { Color } from './types';

/** One opening line to practice. */
export interface DrillLine {
  /** Names the line in saved progress. */
  key: string;
  name: string;
  course: string;
  color: Color;
  san: string;
}

/** A line the user added. */
export interface OwnLine {
  id: string;
  name: string;
  color: Color;
  san: string;
}

export const linesOf = (c: OpeningCourse): DrillLine[] => c.lines.map((l) => ({ key: `${c.id}/${l.name}`, name: l.name, course: c.name, color: c.color, san: l.san }));
export const ownDrill = (l: OwnLine): DrillLine => ({ key: `own/${l.id}`, name: l.name, course: 'My lines', color: l.color, san: l.san });
export const allLines = (own: OwnLine[]): DrillLine[] => [...OPENINGS.flatMap(linesOf), ...own.map(ownDrill)];

export const pliesOfLine = (l: Pick<DrillLine, 'san'>): Ply[] => parseGame(l.san).plies;

const MAX_PLIES = 60;
/** Check a line typed or pasted by the user. Throws an Error that says what's wrong. */
export function readOwnLine(name: string, color: Color, text: string, id: string): OwnLine {
  const game = parseGame(text);
  if (game.headers.FEN) throw new Error('A line has to start from the normal starting position.');
  const plies = game.plies.slice(0, MAX_PLIES);
  // A line ends with your own move.
  if (plies.length && plies[plies.length - 1].color !== color) plies.pop();
  if (plies.filter((p) => p.color === color).length < 2) throw new Error('Add at least two moves for your side.');
  return { id, name: name.trim().slice(0, 60) || plies.slice(0, 4).map((p) => p.san).join(' '), color, san: plies.map((p) => p.san).join(' ') };
}

/** Lines saved in this browser, without any that no longer read. */
export function readOwnLines(raw: unknown): OwnLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((l): l is OwnLine => {
    try {
      return typeof l.id === 'string' && typeof l.name === 'string' && (l.color === 'w' || l.color === 'b') && pliesOfLine(l).length > 1;
    } catch {
      return false;
    }
  });
}

// ---------- spaced repetition ----------

export interface Card {
  /** Clean runs in a row. */
  level: number;
  /** When to practice it again (ms). */
  due: number;
}
export type Cards = Record<string, Card>;

/** Days until the next review, after the first clean run, the second, and so on. */
export const REVIEW_DAYS = [1, 3, 7, 16, 35, 90];
const DAY = 86_400_000;

export function grade(card: Card | undefined, clean: boolean, now: number): Card {
  if (!clean) return { level: 0, due: now };
  // Running through a line before it is due is fine, but earns nothing.
  if (card && card.level > 0 && card.due > now) return card;
  const level = (card?.level ?? 0) + 1;
  return { level, due: now + REVIEW_DAYS[Math.min(level, REVIEW_DAYS.length) - 1] * DAY };
}

export const isDue = (card: Card | undefined, now: number) => !!card && card.due <= now;

export function readCards(raw: unknown): Cards {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(Object.entries(raw as Cards).filter(([, c]) => Number.isFinite(c?.level) && Number.isFinite(c?.due)));
}

/** "tomorrow", "in 3 days". */
export function whenDue(due: number, now: number): string {
  const days = Math.max(1, Math.round((due - now) / DAY));
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}
