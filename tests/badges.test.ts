import { describe, expect, it } from 'vitest';
import { BADGES } from '../src/config/badges';
import { ENDGAMES } from '../src/config/endgames';
import { PERSONAS, REMATCHES } from '../src/config/personas';
import { VARIANTS } from '../src/config/variants';
import { award, countEarned, factsOf, ONLINE_WIN, readEarned, readFeats, spotlight, variantFeat, type Memory } from '../src/lib/badges';
import { readDaily } from '../src/lib/daily';
import type { PastGame } from '../src/lib/history';
import type { GameStat } from '../src/lib/stats';

const nothing: Memory = { past: [], trophies: {}, puzzles: null, rush: 0, cards: {}, endgames: [], mistakes: [], famous: {}, daily: readDaily(null, '2026-12-31'), stats: [], feats: [] };
const game = (more: Partial<PastGame> = {}): PastGame => ({ id: 'p1', at: 1, moves: Array(38).fill('e2e4').join(' '), result: { result: '1-0', winner: 'w', reason: 'checkmate' }, bot: { color: 'w', level: 5 }, ...more });
const stat = (moves: number, accuracy: number, brilliants?: number): GameStat => ({ id: `${moves}`, at: 1, player: 'a', rival: 'b', color: 'w', result: 'win', opening: null, accuracy, brilliants, phases: { opening: { moves, slips: 0 }, middlegame: { moves: 0, slips: 0 }, endgame: { moves: 0, slips: 0 } } });
const earnedBy = (m: Partial<Memory>) => Object.keys(award(null, factsOf({ ...nothing, ...m }), 5).at);

describe('badges', () => {
  it('have their own ids, and none comes for free', () => {
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(BADGES.length);
    expect(earnedBy({})).toEqual([]);
  });
  it('come from games against the computer', () => {
    expect(earnedBy({ past: [game()] })).toEqual(['first-win', 'no-help', 'quick-mate', 'strong-win']);
    expect(earnedBy({ past: [game({ bot: { color: 'b', level: 8 } })] })).toEqual([]);
    expect(earnedBy({ past: [game({ minutes: 5, bot: { color: 'w', level: 1, hinted: true }, moves: Array(41).fill('e2e4').join(' ') })] })).toEqual(['first-win', 'clock-win']);
    expect(earnedBy({ past: [game({ bot: undefined, names: { w: 'A', b: 'B' } })] })).toEqual(['friend-game']);
  });
  it('count a win over a character once', () => {
    const facts = factsOf({ ...nothing, past: [game({ bot: { color: 'w', level: 1, persona: 'pip' } })], trophies: { pip: { wins: 1, clean: true } } });
    expect([facts.wins, facts.characters]).toEqual([1, 1]);
  });
  it('can all be earned', () => {
    const all: Memory = {
      ...nothing,
      past: [game({ minutes: 5 }), game({ bot: undefined, names: { w: 'A', b: 'B' } })],
      trophies: Object.fromEntries([...PERSONAS, ...REMATCHES].map((p) => [p.id, { wins: 4, clean: true }])),
      puzzles: { rating: 2000, played: 600, solved: 500, streak: 0, best: 0, seen: [], missed: [] },
      rush: 20,
      cards: Object.fromEntries([1, 2, 3, 4, 5].map((i) => [i, { level: 1, due: 0 }])),
      endgames: ENDGAMES.map((e) => e.id),
      mistakes: Array(10).fill({ card: { level: 1, due: 0 } }),
      famous: { reti: 100 },
      daily: { ...nothing.daily, best: 30 },
      stats: Array.from({ length: 10 }, (_, i) => stat(15 + i, 90, 1)),
      feats: [ONLINE_WIN, ...VARIANTS.map((v) => variantFeat(v.id))],
    };
    expect(earnedBy(all)).toEqual(BADGES.map((b) => b.id));
  });
  it('are not given for a rating you picked or a game of a few moves', () => {
    expect(earnedBy({ puzzles: { rating: 2100, played: 3, solved: 3, streak: 0, best: 0, seen: [], missed: [] }, stats: [stat(6, 100)] })).toEqual([]);
  });
  it('do not round up', () => expect(factsOf({ ...nothing, stats: [stat(20, 89.9)] }).accuracy).toBe(89));
});

describe('keeping them', () => {
  const won = factsOf({ ...nothing, past: [game()] });
  it('gives no date to what was there before, and keeps a badge for good', () => {
    const first = award(null, won, 100);
    expect(first.at['first-win']).toBe(0);
    const later = award({ ...first, fresh: [] }, factsOf({ ...nothing, rush: 10 }), 200);
    expect([later.at['rush-10'], later.at['first-win'], later.fresh, countEarned(later)]).toEqual([200, 0, ['rush-10'], 5]);
    expect(award(later, won, 300)).toBe(later);
    expect(spotlight(later, won).id).toBe('rush-10');
  });
  it('otherwise shows the closest one', () => expect(spotlight({ at: {}, fresh: [] }, factsOf({ ...nothing, rush: 9 })).id).toBe('rush-10'));
  it('only reads what makes sense', () => {
    expect([null, 3, {}, { at: 1 }].map(readEarned)).toEqual([null, null, null, null]);
    expect(readEarned({ at: { a: 1, b: 'x' }, fresh: ['a', 'b', 4] })).toEqual({ at: { a: 1 }, fresh: ['a'] });
    expect([readFeats('x'), readFeats(['a', 'a', 2])]).toEqual([[], ['a']]);
  });
});
