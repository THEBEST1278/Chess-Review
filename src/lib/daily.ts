/** The daily goal: what you did today, and the days you made it. Days go by the clock on the wall. */

export interface Goal {
  id: string;
  label: string;
  puzzles: number;
  games: number;
}
export const GOALS: Goal[] = [
  { id: 'p5', label: '5 puzzles', puzzles: 5, games: 0 },
  { id: 'p15', label: '15 puzzles', puzzles: 15, games: 0 },
  { id: 'g1', label: '1 game', puzzles: 0, games: 1 },
  { id: 'both', label: '1 game + 5 puzzles', puzzles: 5, games: 1 },
];
export const goalById = (id: string | null): Goal | undefined => GOALS.find((g) => g.id === id);

export interface Daily {
  /** Null until one is picked. */
  goal: string | null;
  /** The day the counts below belong to. */
  day: string;
  puzzles: number;
  games: number;
  /** Games already counted, so that opening one again doesn't count it twice. */
  counted: string[];
  /** The days the goal was met, oldest first. */
  done: string[];
  /** Longest streak. */
  best: number;
}

/** A game that was given up counts only from here on, in half-moves. */
const REAL_GAME = 20;
const COUNTED_LIMIT = 40;
const DAYS_LIMIT = 1500;
const DAY = /^\d{4}-\d\d-\d\d$/;

export function dayOf(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
/** `n` days later; counted in UTC, where every day is as long as the next. */
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** What was stored, as it stands today: yesterday's counts are gone. */
export function readDaily(raw: unknown, today: string): Daily {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Daily, unknown>>;
  const count = (v: unknown) => (Number.isInteger(v) && (v as number) > 0 ? (v as number) : 0);
  const texts = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const same = r.day === today;
  return {
    goal: typeof r.goal === 'string' && goalById(r.goal) ? r.goal : null,
    day: today,
    puzzles: same ? count(r.puzzles) : 0,
    games: same ? count(r.games) : 0,
    counted: texts(r.counted),
    done: [...new Set(texts(r.done).filter((d) => DAY.test(d) && Date.parse(d)))].sort(),
    best: count(r.best),
  };
}

export const isDone = (d: Daily): boolean => d.done.includes(d.day);

/** Days in a row up to today, or up to yesterday while today can still be saved. */
export function streakOf(d: Daily): number {
  const done = new Set(d.done);
  let day = isDone(d) ? d.day : addDays(d.day, -1);
  let n = 0;
  for (; done.has(day); day = addDays(day, -1)) n++;
  return n;
}

/** How much of today's goal is done, from 0 to 1. */
export function progressOf(d: Daily): number {
  const goal = goalById(d.goal);
  if (!goal) return 0;
  if (isDone(d)) return 1;
  const parts = [[d.puzzles, goal.puzzles], [d.games, goal.games]].filter(([, want]) => want > 0);
  return parts.reduce((sum, [have, want]) => sum + Math.min(1, have / want), 0) / parts.length;
}

/** Tick today off if the goal is met. Once done a day stays done, whatever the goal becomes later. */
function settle(d: Daily): Daily {
  if (isDone(d) || progressOf(d) < 1) return d;
  const next = { ...d, done: [...d.done, d.day].sort().slice(-DAYS_LIMIT) };
  return { ...next, best: Math.max(d.best, streakOf(next)) };
}

export const pickGoal = (d: Daily, goal: string): Daily => settle({ ...d, goal });
export const addPuzzle = (d: Daily): Daily => settle({ ...d, puzzles: d.puzzles + 1 });
export const addGame = (d: Daily, id: string): Daily => (d.counted.includes(id) ? d : settle({ ...d, games: d.games + 1, counted: [...d.counted, id].slice(-COUNTED_LIMIT) }));

/** Played to its end by the rules, or at least a while. */
export const isRealGame = (plies: number, byRule: boolean): boolean => byRule || plies >= REAL_GAME;
