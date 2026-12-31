import { describe, expect, it } from 'vitest';
import { soundFor, type Heard } from '../src/lib/boardSound';
import { parseGame } from '../src/lib/pgn';
import type { Puzzle } from '../src/lib/puzzles';
import { buildReport } from '../src/lib/review';
import { clockText, pickRush, readRush } from '../src/lib/rush';
import { addStat, byOpening, dateOf, phaseOf, readStats, slipRates, statOf, tally, trend, type GameStat } from '../src/lib/stats';
import type { PositionEval } from '../src/lib/types';

const heard = (fen: string, more: Partial<Heard> = {}): Heard => ({ fen, lastMove: ['e2', 'e4'], check: false, mate: false, boom: false, ...more });

describe('sounds', () => {
  const [a, b, taken] = ['4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', '4k3/8/8/3p4/4P3/8/8/5K2 b - - 1 1', '4k3/8/8/3P4/8/8/8/4K3 b - - 0 1'];
  it('fits what happened', () => {
    expect(soundFor(heard(a), heard(b))).toBe('move');
    expect(soundFor(heard(a), heard(taken))).toBe('capture');
    expect(soundFor(heard(a), heard(taken, { check: true }))).toBe('check');
    expect(soundFor(heard(a), heard(taken, { check: true, mate: true }))).toBe('mate');
    expect(soundFor(heard(a), heard(taken, { boom: true }))).toBe('boom');
  });
  it('is silent without a move, and gives nothing away in the fog', () => {
    expect(soundFor(heard(a), heard(a))).toBeNull();
    expect(soundFor(heard(a), heard(b, { lastMove: undefined }))).toBeNull();
    // A black pawn slipped out of White's sight.
    const gone = '4k3/8/8/8/4P3/8/8/4K3 w - - 0 1';
    expect(soundFor(heard(a, { fogFor: 'white' }), heard(gone, { fogFor: 'white' }))).toBe('move');
    expect(soundFor(heard(a, { fogFor: 'black' }), heard(gone, { fogFor: 'black' }))).toBe('capture');
  });
});

describe('puzzle rush', () => {
  const all = Array.from({ length: 2300 }, (_, i): Puzzle => ({ id: `p${i}`, fen: '', moves: [], rating: 400 + i, themes: [] }));
  it('gets harder and never repeats', () => {
    const used = new Set<string>();
    const ratings = Array.from({ length: 60 }, (_, i) => {
      const p = pickRush(all, i, used, Math.random);
      expect(used.has(p.id)).toBe(false);
      used.add(p.id);
      return p.rating;
    });
    expect(ratings[0]).toBeLessThan(620);
    expect(ratings[20]).toBeGreaterThan(1450);
    expect(ratings[59]).toBeGreaterThan(2500);
  });
  it('reads the clock and the record', () => {
    expect([180000, 65000, 900, -5].map(clockText)).toEqual(['3:00', '1:05', '0:01', '0:00']);
    expect(readRush({ best: 'x' })).toEqual({ best: 0, runs: 0 });
  });
});

const stat = (id: number, more: Partial<GameStat> = {}): GameStat => ({
  id: `g${id}`, at: id, player: 'Ana', rival: 'Ben', color: 'w', result: 'win', opening: 'Italian Game', accuracy: 80,
  phases: { opening: { moves: 10, slips: 1 }, middlegame: { moves: 20, slips: 4 }, endgame: { moves: 2, slips: 1 } }, ...more,
});

describe('stats', () => {
  it('come from a review', () => {
    const cp = (value: number, move: string): PositionEval => ({ depth: 12, lines: [{ depth: 12, move, score: { type: 'cp', value }, pv: [move] }] });
    const game = parseGame('[Date "2026.12.03"]\n[Result "0-1"]\n\n1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 0-1');
    const evals = [cp(30, 'e2e4'), cp(-30, 'e7e5'), cp(30, 'g1f3'), cp(0, 'b8c6'), cp(10, 'f1c4'), cp(900, 'e8f7'), cp(-900, 'g1f3')];
    const report = buildReport(game, evals, { isBook: [], openingAtPly: [], opening: undefined });
    const s = statOf(game, report, 'Sicilian Defense: Najdorf', { id: 'x', at: 1, color: 'w', player: 'Ana', rival: 'Ben' })!;
    expect(s).toMatchObject({ result: 'loss', opening: 'Sicilian Defense', phases: { opening: { moves: 3, slips: 1 }, endgame: { moves: 0 } } });
    expect(readStats(JSON.parse(JSON.stringify([s, null, { id: 'y' }])))).toEqual([s]);
    expect(new Date(dateOf(game.headers)!).getDate()).toBe(3);
    expect(dateOf({ Date: '????.??.??' })).toBeNull();
  });
  it('know the phases', () => {
    const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(phaseOf({ fenBefore: start, moveNumber: 10 })).toBe('opening');
    expect(phaseOf({ fenBefore: start, moveNumber: 11 })).toBe('middlegame');
    expect(phaseOf({ fenBefore: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w - - 0 1', moveNumber: 8 })).toBe('endgame');
  });
  it('add up', () => {
    const games = [stat(1), stat(2, { result: 'draw', accuracy: 60 }), stat(3, { result: 'loss', color: 'b' }), stat(4, { result: null, opening: null })];
    expect(tally(games)).toMatchObject({ win: 1, draw: 1, loss: 1, played: 3, score: 0.5 });
    expect(byOpening(games).map((o) => [o.color, o.played, o.accuracy])).toEqual([['w', 2, 70], ['b', 1, 80]]);
    expect(trend(games, 2)).toEqual([80, 70, 70, 80]);
    expect(slipRates(games).map((r) => r.rate)).toEqual([10, 20, null]);
    expect(addStat(games, stat(2, { accuracy: 99 })).map((g) => g.accuracy)).toEqual([80, 99, 80, 80]);
  });
});
