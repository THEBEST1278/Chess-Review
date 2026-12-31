import { describe, expect, it } from 'vitest';
import { addDays, addGame, addPuzzle, dayOf, GOALS, isDone, isRealGame, pickGoal, progressOf, readDaily, streakOf, type Daily } from '../src/lib/daily';

const on = (day: string, from: unknown = null) => readDaily(from && JSON.parse(JSON.stringify(from)), day);
const puzzles = (d: Daily, n: number) => Array.from({ length: n }).reduce<Daily>((x) => addPuzzle(x), d);

describe('daily goal', () => {
  it('is done after five puzzles, and only counts the day once', () => {
    let d = puzzles(pickGoal(on('2026-12-30'), 'p5'), 4);
    expect([isDone(d), progressOf(d), streakOf(d)]).toEqual([false, 0.8, 0]);
    d = puzzles(d, 3);
    expect([isDone(d), progressOf(d), streakOf(d), d.done.length]).toEqual([true, 1, 1, 1]);
  });
  it('builds a streak over a new year, and starts over after a missed day', () => {
    let d = pickGoal(on('2026-12-30'), 'p5');
    for (const day of ['2026-12-30', '2026-12-31', '2027-01-01']) d = puzzles(on(day, d), 5);
    expect([streakOf(d), d.best]).toEqual([3, 3]);
    const next = on('2027-01-02', d);
    expect([next.puzzles, isDone(next), streakOf(next)]).toEqual([0, false, 3]);
    const late = on('2027-01-03', d);
    expect([streakOf(late), late.best]).toEqual([0, 3]);
    expect(streakOf(puzzles(late, 5))).toBe(1);
  });
  it('counts a game once, even on another day', () => {
    let d = addGame(addGame(on('2026-12-30'), 'p1'), 'p1');
    expect(d.games).toBe(1);
    d = pickGoal(d, 'g1');
    expect(isDone(d)).toBe(true);
    expect(isDone(addGame(on('2026-12-31', d), 'p1'))).toBe(false);
    expect(isDone(addGame(on('2026-12-31', d), 'p2'))).toBe(true);
  });
  it('needs both parts of a double goal', () => {
    let d = puzzles(pickGoal(on('2026-12-30'), 'both'), 9);
    expect([isDone(d), progressOf(d)]).toEqual([false, 0.5]);
    d = addGame(d, 'x');
    expect(isDone(d)).toBe(true);
  });
  it('counts what was done before a goal was picked, and never undoes a day', () => {
    const d = puzzles(on('2026-12-30'), 5);
    expect(isDone(d)).toBe(false);
    const picked = pickGoal(d, 'p5');
    expect(isDone(picked)).toBe(true);
    expect(isDone(pickGoal(picked, 'p15'))).toBe(true);
  });
  it('ignores games given up right away', () => {
    expect([isRealGame(2, false), isRealGame(20, false), isRealGame(4, true)]).toEqual([false, true, true]);
  });
  it('reads anything without falling over', () => {
    for (const bad of [null, 7, 'x', [], { goal: 'nope', day: 3, puzzles: -2, games: 'a', counted: 5, done: ['2026-99-99', 4], best: NaN }]) {
      expect(on('2026-12-30', bad)).toEqual({ goal: null, day: '2026-12-30', puzzles: 0, games: 0, counted: [], done: [], best: 0 });
    }
  });
  it('knows its days', () => {
    expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect([addDays('2028-02-28', 1), addDays('2026-01-01', -1), addDays('2026-03-29', 1)]).toEqual(['2028-02-29', '2025-12-31', '2026-03-30']);
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length);
  });
});
