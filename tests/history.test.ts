import { describe, expect, it } from 'vitest';
import { addPast, HISTORY_LIMIT, pairRecord, readPast, recordOf, rivalKey, worthKeeping, type PastGame } from '../src/lib/history';
import { friendSource, playedSource } from '../src/ui/gameSource';
import { previewFen } from '../src/ui/Board';
import { Chess } from 'chess.js';

const win = { result: '1-0', winner: 'w', reason: 'checkmate' } as const;
const lost = { result: '0-1', winner: 'b', reason: 'timeout' } as const;
const draw = { result: '1/2-1/2', winner: null, reason: 'stalemate' } as const;
const game = (at: number, more: Partial<PastGame> = {}): PastGame => ({ id: `p${at}`, at, moves: 'e2e4 e7e5', result: win, bot: { color: 'w', level: 3, persona: 'rocky' }, ...more });
const pair = (at: number, w: string, b: string, result: PastGame['result']) => game(at, { bot: undefined, names: { w, b }, result });

describe('past games', () => {
  it('are kept newest first, each once, up to a limit', () => {
    const all = [3, 1, 2].reduce((list, at) => addPast(list, game(at)), [] as PastGame[]);
    expect(all.map((g) => g.at)).toEqual([3, 2, 1]);
    const again = addPast(all, game(2, { result: lost }));
    expect(again).toHaveLength(3);
    expect(again[1].result).toEqual(lost);
    const many = Array.from({ length: HISTORY_LIMIT + 5 }, (_, i) => game(i)).reduce(addPast, []);
    expect(many).toHaveLength(HISTORY_LIMIT);
    expect(many.at(-1)!.at).toBe(5);
  });
  it('keep finished games, and unfinished ones that got somewhere', () => {
    const long = Array(10).fill('e2e4').join(' ');
    expect([game(1), game(1, { result: null }), game(1, { result: null, moves: long }), game(1, { moves: 'e2e4' })].map(worthKeeping)).toEqual([true, false, true, false]);
  });
  it('survive a round trip, and drop what is broken', () => {
    const good = [game(2), pair(1, 'Ana', 'Ben', null)];
    expect(readPast(JSON.parse(JSON.stringify(good)))).toHaveLength(2);
    expect(readPast([null, {}, game(1, { moves: 'nonsense' }), game(1, { result: {} as never }), game(1, { bot: undefined }), game(NaN)])).toEqual([]);
    expect(readPast('x')).toEqual([]);
  });
  it('count your record, and that of two friends whoever had White', () => {
    expect(recordOf([game(1), game(2, { result: lost }), game(3, { bot: { color: 'b', level: 1 }, result: lost }), game(4, { result: draw }), game(5, { result: null }), pair(6, 'a', 'b', win)])).toEqual({ won: 2, drawn: 1, lost: 1 });
    const two = [pair(1, 'Ana', 'Ben', win), pair(2, 'ben', 'ana ', win), pair(3, 'Ben', 'Ana', lost), pair(4, 'Ana', 'Ben', draw)];
    expect(new Set(two.map(rivalKey)).size).toBe(1);
    expect(pairRecord(two)).toEqual({ wins: [['Ana', 2], ['Ben', 1]], drawn: 1 });
    expect(rivalKey(game(1))).not.toBe(rivalKey(game(1, { bot: { color: 'w', level: 3 } })));
  });
  it('open in the review with the day they were played', () => {
    const at = new Date(2026, 4, 6, 12).getTime();
    const mine = playedSource({ moves: ['e2e4', 'e7e5'], result: lost, startedAt: at, color: 'b', level: 3, persona: 'rocky' });
    expect(mine).toMatchObject({ white: { name: 'Rocky' }, black: { name: 'You' }, userColor: 'b', playedAt: at });
    expect(mine.pgn).toContain('[Date "2026.05.06"]');
    expect(friendSource({ moves: ['e2e4'], result: null, startedAt: at, names: { w: 'Ana', b: 'Ben' } }).pgn).toContain('[White "Ana"]');
  });
});

describe('a move waiting for its ✓', () => {
  it.each([
    ['a capture', 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'e4d5'],
    ['castling short', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1'],
    ['castling long', 'r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1', 'e8c8'],
    ['en passant', 'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 2', 'd4e3'],
    ['a promotion', '4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8n'],
  ])('looks like the real thing: %s', (_, fen, uci) => {
    const chess = new Chess(fen);
    chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const shown = previewFen(fen, uci).split(' ');
    expect(shown[0]).toBe(chess.fen().split(' ')[0]);
    expect(shown[1]).toBe(fen.split(' ')[1]);
  });
});
