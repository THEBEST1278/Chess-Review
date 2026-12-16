import { describe, expect, it } from 'vitest';
import { classifyMove, couldBeTricky, type MoveFacts } from '../src/lib/classify';
import { parseGame } from '../src/lib/pgn';
import { createsThreat, isTricky, setsProblem } from '../src/lib/tricky';
import type { EngineLine, PositionEval, Score } from '../src/lib/types';

const cp = (value: number): Score => ({ type: 'cp', value });
const line = (move: string, score: Score): EngineLine => ({ move, score, pv: [move], depth: 16 });
const pos = (...lines: EngineLine[]): PositionEval => ({ lines, depth: 16 });
const facts = (over: Partial<MoveFacts>): MoveFacts => ({
  isBook: false, playedIsBest: false, bestEP: 0.6, playedEP: 0.56, secondEP: 0.55, sacrifice: 0, isRecapture: false, ...over,
});

// After 1. e4 e5 2. Bc4 Nc6: White to move.
const beforeQh5 = parseGame('1. e4 e5 2. Bc4 Nc6 *').fens[4];
// White knight can jump to d5, forking an undefended rook and queen.
const forkFen = '4k3/8/1r3q2/8/8/2N5/8/4K3 w - - 0 1';

describe('threat detection', () => {
  it('sees a mate-in-one threat (Qh5 eyeing f7)', () => {
    expect(createsThreat(beforeQh5, 'd1h5')).toBe(true);
    expect(createsThreat(beforeQh5, 'b1c3')).toBe(false);
  });
  it('sees a fork that would win material', () => {
    expect(createsThreat(forkFen, 'c3d5')).toBe(true);
    expect(createsThreat(forkFen, 'c3e2')).toBe(false);
  });
  it('counts a sacrifice as setting a problem', () => {
    const greek = 'r1bq1rk1/pppn1ppp/4p3/3pP3/1b1P4/2NB1N2/PPP2PPP/R1BQK2R w KQ - 0 8';
    expect(setsProblem(greek, 'd3h7')).toBe(true);
    expect(setsProblem(greek, 'e1g1')).toBe(false);
  });
});

describe('isTricky', () => {
  const hardToFace = pos(line('g7g6', cp(-20)), line('g8f6', cp(-400))); // only g6 holds for Black
  it('needs a trick, a single good defense, and a non-tricky best move', () => {
    expect(isTricky(beforeQh5, 'd1h5', 'g1f3', hardToFace)).toBe(true);
  });
  it('is not tricky when the defense is easy', () => {
    expect(isTricky(beforeQh5, 'd1h5', 'g1f3', pos(line('g7g6', cp(-20)), line('d8e7', cp(-40))))).toBe(false);
  });
  it('is not tricky when the best move is the same kind of trick', () => {
    expect(isTricky(beforeQh5, 'd1h5', 'd1f3', hardToFace)).toBe(false);
  });
  it('is not tricky for a plain trade answered by a recapture', () => {
    // 1. e4 d5: exd5 with Qxd5 as the only good reply is just a trade.
    const fen = parseGame('1. e4 d5 *').fens[2];
    expect(isTricky(fen, 'e4d5', 'b1c3', pos(line('d8d5', cp(-20)), line('g8f6', cp(-300))))).toBe(false);
  });
  it('is not tricky for a quiet move', () => {
    expect(isTricky(beforeQh5, 'b1c3', 'g1f3', hardToFace)).toBe(false);
  });
});

describe('classifyMove with Tricky', () => {
  it('relabels a Good or Inaccuracy move', () => {
    expect(classifyMove(facts({ playedEP: 0.57, tricky: true }))).toBe('tricky'); // EPL 0.03: Good
    expect(classifyMove(facts({ playedEP: 0.52, tricky: true }))).toBe('tricky'); // EPL 0.08: Inaccuracy
  });
  it('leaves other bands alone', () => {
    expect(classifyMove(facts({ playedEP: 0.59, tricky: true }))).toBe('excellent');
    expect(classifyMove(facts({ playedEP: 0.45, tricky: true }))).toBe('mistake');
    expect(classifyMove(facts({ playedIsBest: true, playedEP: 0.6, tricky: true }))).toBe('best');
    expect(classifyMove(facts({ isBook: true, tricky: true }))).toBe('book');
  });
  it('only runs the detector where it can matter', () => {
    expect(couldBeTricky(facts({ playedEP: 0.57 }))).toBe(true);
    expect(couldBeTricky(facts({ playedEP: 0.59 }))).toBe(false);
    expect(couldBeTricky(facts({ playedIsBest: true }))).toBe(false);
  });
});
