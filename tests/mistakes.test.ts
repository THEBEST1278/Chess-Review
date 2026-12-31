import { describe, expect, it } from 'vitest';
import { mergeGame, mistakesOf, playersOf, readMistakes, toPractice, type Mistake } from '../src/lib/mistakes';
import { parseGame } from '../src/lib/pgn';
import { buildReport } from '../src/lib/review';
import type { PositionEval } from '../src/lib/types';

const cp = (value: number, move: string, second?: [number, string]): PositionEval => ({
  depth: 12,
  lines: [{ depth: 12, move, score: { type: 'cp', value }, pv: [move] }, ...(second ? [{ depth: 12, move: second[1], score: { type: 'cp' as const, value: second[0] }, pv: [second[1]] }] : [])],
});
// White hangs the queen on move 3.
const game = parseGame('1. e4 e5 2. Qh5 Nc6 3. Qxf7+ Kxf7 *');
const evals = [cp(30, 'e2e4'), cp(-30, 'e7e5'), cp(30, 'g1f3', [20, 'h2h3']), cp(0, 'b8c6'), cp(10, 'f1c4', [0, 'g1f3']), cp(900, 'e8f7'), cp(-900, 'g1f3')];
const report = buildReport(game, evals, { isBook: [], openingAtPly: [], opening: undefined });
const info = { id: 'g1', color: 'w' as const, player: 'Ana', rival: 'Ben' };

describe('mistakes to practice', () => {
  it('takes only your own mistakes, with every good move', () => {
    const found = mistakesOf(game, report, info, 5);
    const m = found.find((x) => x.playedSan === 'Qxf7+')!;
    expect(m).toMatchObject({ id: 'g1#4', kind: 'blunder', good: ['f1c4', 'g1f3'], setup: { uci: 'b8c6' }, rival: 'Ben' });
    expect(found.every((x) => x.fen.includes(' w '))).toBe(true);
    expect(mistakesOf(game, report, { ...info, color: 'b' }, 5)).toEqual([]);
    expect(readMistakes(JSON.parse(JSON.stringify(found)))).toEqual(found);
    expect(readMistakes([null, {}, { ...m, line: [] }])).toEqual([]);
  });

  it('keeps what was learned when a game is reviewed again', () => {
    const [m] = mistakesOf(game, report, info, 5);
    const other: Mistake = { ...m, id: 'g2#0', game: 'g2', player: 'Zed', savedAt: 9 };
    const learned = { ...m, card: { step: 1, due: 1000 } as unknown as Mistake['card'] };
    const all = mergeGame([learned, other], 'g1', [{ ...m, savedAt: 77 }]);
    expect(all.find((x) => x.game === 'g1')).toMatchObject({ savedAt: 5, card: learned.card });
    expect(playersOf(all)).toEqual(['Ana', 'Zed']);
    expect(toPractice(all, null, 10).map((x) => x.id)).toEqual(['g2#0']);
    expect(toPractice(all, 'Ana', 2000)).toHaveLength(1);
    expect(mergeGame(all, 'g1', []).map((x) => x.game)).toEqual(['g2']);
  });
});
