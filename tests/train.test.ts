import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { ENDGAMES, HOLD_MOVES } from '../src/config/endgames';
import { OPENINGS } from '../src/config/openings';
import { PUZZLE_THEMES } from '../src/config/puzzles';
import puzzleFile from '../data/puzzles/puzzles.json';
import { allLines, grade, isDue, pliesOfLine, readCards, readOwnLine, readOwnLines, whenDue } from '../src/lib/drill';
import { endgameOutcome, hasSlipped } from '../src/lib/endgame';
import { judge, newProgress, newRating, pickPuzzle, readProgress, readPuzzles, record, solverOf, type Puzzle } from '../src/lib/puzzles';

const puzzles = readPuzzles(puzzleFile);

describe('the bundled puzzles', () => {
  it('are all playable and end with your move', () => {
    for (const p of puzzles) {
      const chess = new Chess(p.fen);
      for (const m of p.moves) chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      expect(p.moves.length % 2, p.id).toBe(0);
      expect(p.rating).toBeGreaterThan(300);
      if (p.themes.some((t) => /^mateIn\d$/.test(t))) expect(chess.isCheckmate(), p.id).toBe(true);
    }
    expect(new Set(puzzles.map((p) => p.id)).size).toBe(puzzles.length);
  });
  it('cover every theme on offer', () => {
    for (const [id] of PUZZLE_THEMES) expect(puzzles.filter((p) => p.themes.includes(id)).length, id).toBeGreaterThan(50);
  });
});

describe('solving', () => {
  // Black blunders, White has two ways to mate on the back rank.
  const mate: Puzzle = { id: 'x', fen: '1r4k1/5ppp/8/8/8/8/8/K2QR3 b - - 0 1', moves: ['b8a8', 'e1e8', 'a8e8', 'd1d8'], rating: 1000, themes: [] };
  it('accepts the solution', () => {
    expect(solverOf(mate)).toBe('w');
    const chess = new Chess(mate.fen);
    chess.move('Ra8+');
    expect(judge(mate, 1, chess.fen(), 'e1e8')).toBe('right');
    expect(judge(mate, 1, chess.fen(), 'd1d2')).toBe('wrong');
  });
  it('accepts any checkmate', () => {
    const p: Puzzle = { ...mate, fen: '7k/8/6K1/8/8/8/8/R6Q b - - 0 1', moves: ['h8g8', 'a1a8'] };
    expect(judge(p, 1, '6k1/8/6K1/8/8/8/8/R6Q w - - 1 2', 'a1a8')).toBe('solved');
    expect(judge(p, 1, '6k1/8/6K1/8/8/8/8/R6Q w - - 1 2', 'h1a8')).toBe('solved');
    expect(judge(p, 1, '6k1/8/6K1/8/8/8/8/R6Q w - - 1 2', 'h1b1')).toBe('wrong');
  });
});

describe('puzzle progress', () => {
  it('moves the rating with the result, less once settled', () => {
    expect(newRating(1500, 1500, true, 0)).toBe(1520);
    expect(newRating(1500, 1500, false, 50)).toBe(1490);
    expect(newRating(1500, 2100, true, 0) - 1500).toBeGreaterThan(newRating(1500, 900, true, 0) - 1500);
  });
  it('keeps the streak and the puzzles to retry', () => {
    const [a, b] = puzzles;
    let p = record(newProgress(1500), a, true);
    p = record(p, b, false);
    expect(p).toMatchObject({ played: 2, solved: 1, streak: 0, best: 1, seen: [a.id, b.id], missed: [b.id] });
    expect(record(p, b, true).missed).toEqual([]);
  });
  it('picks unseen puzzles near your rating', () => {
    const p = newProgress(1500);
    const first = pickPuzzle(puzzles, null, p, () => 0)!;
    expect(pickPuzzle(puzzles, null, { ...p, seen: [first.id] }, () => 0)!.id).not.toBe(first.id);
    expect(pickPuzzle(puzzles, 'fork', p, () => 0.99)!.themes).toContain('fork');
    expect(pickPuzzle([first], null, { ...p, seen: [first.id] }, () => 0)).toBe(first);
    expect(pickPuzzle([], null, p, () => 0)).toBeNull();
  });
  it('ignores broken saved progress', () => {
    expect(readProgress({ rating: 'x' })).toBeNull();
    expect(readProgress({ ...newProgress(900), missed: [1, 'a'] })!.missed).toEqual(['a']);
  });
});

describe('opening lines', () => {
  it('are legal, have unique names and end with your move', () => {
    const keys = allLines([]).map((l) => l.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of OPENINGS)
      for (const l of c.lines) {
        const plies = pliesOfLine(l);
        expect(plies.map((p) => p.san).join(' '), l.name).toBe(l.san);
        expect(plies.filter((p) => p.color === c.color).length, l.name).toBeGreaterThan(3);
      }
  });
  it('reads your own lines, ending them on your move', () => {
    expect(readOwnLine('', 'w', '1. e4 e5 2. Nf3 Nc6', 'a')).toEqual({ id: 'a', name: 'e4 e5 Nf3', color: 'w', san: 'e4 e5 Nf3' });
    expect(readOwnLine('Mine', 'b', 'e4 e5 Nf3 Nc6', 'a').san).toBe('e4 e5 Nf3 Nc6');
    expect(() => readOwnLine('', 'w', '1. e4 e4', 'a')).toThrow();
    expect(() => readOwnLine('', 'w', '1. e4', 'a')).toThrow('two moves');
    expect(readOwnLines([{ id: 'a', name: 'x', color: 'w', san: 'e4 e5 Nf3' }, { id: 'b', name: 'x', color: 'w', san: 'zz' }, null])).toHaveLength(1);
  });
  it('spaces out the reviews', () => {
    const day = 86_400_000;
    const a = grade(undefined, true, 0);
    expect(a).toEqual({ level: 1, due: day });
    expect(isDue(a, day - 1)).toBe(false);
    expect(grade(a, true, 1000)).toEqual(a); // early
    const b = grade(a, true, day);
    expect(b).toEqual({ level: 2, due: 4 * day });
    expect(grade(b, false, 5)).toEqual({ level: 0, due: 5 });
    expect(whenDue(a.due, 0)).toBe('tomorrow');
    expect(whenDue(b.due, day)).toBe('in 3 days');
    expect(readCards({ a, x: { level: 'no' } })).toEqual({ a });
  });
});

describe('endgames', () => {
  const [win] = ENDGAMES;
  const draw = ENDGAMES.find((e) => e.goal === 'draw')!;
  it('start from legal, unfinished positions', () => {
    for (const e of ENDGAMES) expect(new Chess(e.fen).isGameOver(), e.id).toBe(false);
    expect(new Set(ENDGAMES.map((e) => e.id)).size).toBe(ENDGAMES.length);
  });
  it('know when the goal is reached', () => {
    const drawn = { result: '1/2-1/2', winner: null, reason: 'stalemate' } as const;
    expect(endgameOutcome(win, { result: '1-0', winner: 'w', reason: 'checkmate' }, 9, false)).toBe('done');
    expect(endgameOutcome(win, drawn, 9, false)).toBe('failed');
    expect(endgameOutcome(draw, drawn, 9, true)).toBe('done');
    expect(endgameOutcome(draw, null, HOLD_MOVES, false)).toBe('done');
    expect(endgameOutcome(draw, null, HOLD_MOVES, true)).toBeNull();
    expect(endgameOutcome(win, null, 99, false)).toBeNull();
  });
  it('notice a slip', () => {
    expect(hasSlipped(win, { type: 'cp', value: 0 })).toBe(true);
    expect(hasSlipped(win, { type: 'mate', value: -5 })).toBe(false);
    expect(hasSlipped(draw, { type: 'cp', value: 100 })).toBe(false);
    expect(hasSlipped(draw, { type: 'mate', value: 9 })).toBe(true);
  });
});
