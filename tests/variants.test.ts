import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { seededRng } from '../src/lib/botpick';
import { ATOMIC, FOG_OF_WAR, FROGS, METEOR_GAP, METEORS, SECRET_QUEEN, SNAIL_CHESS, WILDEBEEST } from '../src/config/variants';
import { foggedSan, foggedView, guessPosition, visibleSquares, vote } from '../src/lib/fog';
import { customFen, customVariant, isSetup, KINGS_ONLY, mirrored, NEW_SETUP, placePiece, setupProblem, START_BOARD, variantOf, type CustomRules } from '../src/lib/custom';
import { refuges, searchWithSnails, snailPlan } from '../src/lib/snail';
import {
  applyMove,
  crawlsIn,
  disguise,
  inCheck,
  legalMoves,
  moveUci,
  parseFen as parse,
  pseudoMoves,
  pullTrigger,
  replayVariant as replay,
  secretQueenStart,
  snails,
  snailStep,
  squareIndex,
  squareName,
  toFen,
  watchSky,
  type Position,
  type Rules,
} from '../src/lib/variantRules';

const START = FROGS.startFen;
const NORMAL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const N: Rules = { knight: 'n' };
const parseFen = (fen: string, rules: Rules = FROGS) => parse(fen, rules);
const replayVariant = (fen: string, moves: string[], rules: Rules = FROGS) => replay(fen, moves, rules);

function perft(p: Position, depth: number): number {
  const moves = legalMoves(p);
  return depth === 1 ? moves.length : moves.reduce((n, m) => n + perft(applyMove(p, m), depth - 1), 0);
}

describe('frog rules', () => {
  const from = (fen: string, square: string) => legalMoves(parseFen(fen)).map(moveUci).filter((m) => m.startsWith(square));

  it('a frog reaches every empty square and nothing else', () => {
    const jumps = from(START, 'b1');
    expect(jumps).toHaveLength(32);
    expect(jumps).toContain('b1h6');
    expect(jumps).not.toContain('b1a7'); // can't capture
    expect(jumps).not.toContain('b1a2'); // can't land on its own piece
  });
  it('a frog never gives check, but can block one', () => {
    expect(from('4k3/8/8/8/8/8/8/f3R2K b - - 0 1', 'a1').sort()).toEqual(['a1e2', 'a1e3', 'a1e4', 'a1e5', 'a1e6', 'a1e7']);
    expect(from('4k3/8/8/8/8/4F3/8/4K3 b - - 0 1', 'e8')).toHaveLength(5);
  });
  it('a pinned frog stays put', () => {
    expect(from('4r2k/8/8/8/8/8/4F3/4K3 w - - 0 1', 'e2').sort()).toEqual(['e2e3', 'e2e4', 'e2e5', 'e2e6', 'e2e7']);
  });
  it('pawns promote to a frog, not a knight', () => {
    expect(from('7k/P7/8/8/8/8/8/K7 w - - 0 1', 'a7').sort()).toEqual(['a7a8b', 'a7a8f', 'a7a8q', 'a7a8r']);
  });
  it('round-trips FEN', () => {
    for (const fen of [START, NORMAL, 'r3k2r/8/8/3pP3/8/8/8/R3K2R w Kq d6 4 9']) expect(toFen(parseFen(fen))).toBe(fen);
  });
});

describe('games', () => {
  it('writes moves, naming the frog when both can go there', () => {
    const g = replayVariant(START, ['b1e5', 'f7f6', 'e2e4', 'f6e5', 'd1h5', 'g7g6', 'h5g6', 'h7g6']);
    expect(g.plies.map((p) => p.san)).toEqual(['Fbe5', 'f6', 'e4', 'fxe5', 'Qh5+', 'g6', 'Qxg6+', 'hxg6']);
    expect(g.result).toBeNull();
  });
  it('detects mate, repetition and dead draws', () => {
    const mate = replayVariant('6k1/5ppp/8/8/8/8/8/4R1K1 w - - 0 1', ['e1e8']);
    expect(mate.result).toEqual({ result: '1-0', winner: 'w', reason: 'checkmate' });
    expect(mate.plies[0].san).toBe('Re8#');
    // the same mate is no mate when a frog can jump in the way
    expect(replayVariant('6k1/5ppp/8/8/8/8/f7/4R1K1 w - - 0 1', ['e1e8']).result).toBeNull();
    const shuffle = ['b1a3', 'b8a6', 'a3b1', 'a6b8'];
    expect(replayVariant(START, [...shuffle, ...shuffle]).result?.reason).toBe('repetition');
    expect(replayVariant('4k3/8/8/8/8/8/3r4/3K1F2 w - - 0 1', ['d1d2']).result?.reason).toBe('insufficient');
  });
  it('refuses illegal moves', () => {
    expect(() => replayVariant(START, ['b1b8'])).toThrow();
  });
});

describe('russian roulette', () => {
  const play = (moves: string[], fen = NORMAL) => replayVariant(fen, moves, N);
  const always = () => 0;
  const never = () => 0.99;

  it('explodes one time in six', () => {
    const g = play([]);
    expect(pullTrigger(g, 'g1f3', always)).toBe('g1f3*');
    expect(pullTrigger(g, 'g1f3', never)).toBe('g1f3');
    let bangs = 0;
    for (let i = 0; i < 600; i++) if (pullTrigger(g, 'g1f3', () => i / 600).endsWith('*')) bangs++;
    expect(bangs).toBe(100);
  });
  it('removes the piece and what it captured, and hands over the turn', () => {
    const g = play(['e2e4', 'd7d5', 'e4d5*']);
    expect(toFen(g.position)).toBe('rnbqkbnr/ppp1pppp/8/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 2');
    expect(g.plies[2].san).toBe('exd5💥');
    expect(g.lost).toEqual({ w: 1, b: 0 });
    expect(g.since).toEqual({ fen: toFen(g.position), moves: [] });
    expect(play(['e2e4', 'd7d5', 'e4d5*', 'd8d5']).since.moves).toEqual(['d8d5']);
  });
  it('an exploded pawn cannot be taken en passant', () => {
    const g = play(['e2e4*'], '4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1');
    expect(g.legal.map(moveUci)).not.toContain('d4e3');
  });
  it('stops at five per side', () => {
    const moves = ['a2a3*', 'a7a6', 'b2b3*', 'b7b6', 'c2c3*', 'c7c6', 'd2d3*', 'd7d6', 'e2e3*', 'e7e6'];
    const g = play(moves);
    expect(g.lost).toEqual({ w: 5, b: 0 });
    expect(pullTrigger(g, 'f2f3', always)).toBe('f2f3');
    expect(() => play([...moves, 'f2f3*'])).toThrow();
    expect(pullTrigger(play([...moves, 'f2f3']), 'f7f6', always)).toBe('f7f6*');
  });
  it('never blows up a king or the piece shielding it', () => {
    const fen = '4r2k/8/8/8/8/8/3B4/4K2R w K - 0 1';
    const g = play([], fen);
    expect(pullTrigger(g, 'e1f2', always)).toBe('e1f2');
    expect(pullTrigger(g, 'd2e3', always)).toBe('d2e3');
  });
  it('a mating piece that explodes gives no mate', () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1';
    expect(play(['e1e8'], fen).result?.reason).toBe('checkmate');
    expect(play(['e1e8*'], fen).result).toBeNull();
  });
  it('promotes to a knight', () => {
    expect(play([], '7k/P7/8/8/8/8/8/K7 w - - 0 1').legal.map(moveUci)).toContain('a7a8n');
  });
});

describe('fog of war', () => {
  const names = (set: Iterable<number>) => [...set].map(squareName).sort();
  const play = (moves: string[], fen = NORMAL) => replayVariant(fen, moves, FOG_OF_WAR);

  it('shows own squares, reachable squares and pawn attacks only', () => {
    const seen = names(visibleSquares(parseFen(NORMAL, FOG_OF_WAR), 'w'));
    expect(seen).toHaveLength(32);
    expect(seen.every((s) => Number(s[1]) <= 4)).toBe(true);
    const fog = foggedView(play(['e2e4', 'd7d5']).position, 'w');
    expect(toFen(fog.position).split(' ')[0]).toBe('8/8/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR'); // sees d5, not d8
  });
  it('hides a piece blocking a pawn', () => {
    const fog = foggedView(play(['e2e4', 'e7e5']).position, 'w');
    expect(names(fog.hidden)).toContain('e5');
  });
  it('shows a pawn that can be taken en passant', () => {
    expect(names(visibleSquares(play(['e2e4', 'a7a6', 'e4e5', 'd7d5']).position, 'w'))).toEqual(expect.arrayContaining(['d5', 'd6']));
  });
  it('has no check: the king can be left hanging, castle through attacks, and be captured', () => {
    const g = play(['e2e4', 'f7f6', 'd1h5', 'a7a6', 'h5e8']);
    expect(g.plies[2].san).toBe('Qh5');
    expect(g.result).toEqual({ result: '1-0', winner: 'w', reason: 'king-capture' });
    expect(g.legal).toEqual([]);
    expect(legalMoves(parseFen('4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1', FOG_OF_WAR)).map(moveUci)).toEqual(expect.arrayContaining(['e1g1', 'e1c1']));
  });
  it('masks enemy moves in the move list', () => {
    const g = play(['e2e4', 'd7d5', 'b1c3', 'd5e4', 'a2a3', 'g8f6']);
    expect(g.plies.map((p) => foggedSan(p, 'w', FOG_OF_WAR))).toEqual(['e4', 'd5', 'Nc3', 'xe4', 'a3', '?']);
    expect(foggedSan(play(['e2e4', 'd7d5', 'h2h3', 'd5e4']).plies[3], 'w', FOG_OF_WAR)).toBe('?xe4');
  });

  // Play random games and check every guess against what the side can really see.
  it('gives the engine a board that only matches what it has seen', () => {
    const rng = seededRng(7);
    for (let game = 0; game < 12; game++) {
      const moves: string[] = [];
      let g = play([]);
      for (let i = 0; i < 60 && !g.result; i++) {
        const me = g.position.turn;
        const guess = guessPosition(NORMAL, g.plies, me, FOG_OF_WAR, rng);
        for (const s of visibleSquares(g.position, me)) expect(guess.board[s]).toEqual(g.position.board[s]);
        expect(pseudoMoves(guess).map(moveUci).sort()).toEqual(g.legal.map(moveUci).sort());
        expect(guess.board.filter((x) => x?.type === 'k' && x.color !== me)).toHaveLength(1);
        expect(guess.board.filter((x) => x?.type === 'p').every((_, k) => k < 16)).toBe(true);
        moves.push(moveUci(g.legal[Math.floor(rng() * g.legal.length)]));
        g = play(moves);
      }
    }
  });
  it('does not tell the engine about moves it could not see', () => {
    // White's hidden knight and bishop moves must leave black's guess unchanged.
    const a = guessPosition(NORMAL, play(['g1f3']).plies, 'b', FOG_OF_WAR, () => 0);
    const b = guessPosition(NORMAL, play(['b1c3']).plies, 'b', FOG_OF_WAR, () => 0);
    expect(toFen(a)).toBe(toFen(b));
  });
  it('takes the majority vote', () => {
    expect(vote(['a2a3', 'e2e4', 'e2e4'])).toBe('e2e4');
    expect(vote(['a2a3', 'e2e4'])).toBe('a2a3');
  });
});

describe('secret queen', () => {
  const START_D = 'rnbqkbnr/pppppsp1/7p/8/8/8/PPPSPPPP/RNBQKBNR w KQkq - 0 1';
  const play = (moves: string[], fen = START_D) => replayVariant(fen, moves, SECRET_QUEEN);
  const board = (g: { position: Position }) => toFen(g.position).split(' ')[0];

  it('deals every pawn evenly, one per side', () => {
    const counts = Array(8).fill(0);
    for (let i = 0; i < 80; i++) counts[secretQueenStart(() => i / 80).split(' ')[0].split('/')[6].indexOf('S')]++;
    expect(counts).toEqual(Array(8).fill(10));
    expect(secretQueenStart(() => 0.999)).toBe('rnbqkbnr/ppppppps/8/8/8/8/PPPPPPPS/RNBQKBNR w KQkq - 0 1');
  });
  it('moves exactly like a queen', () => {
    const list = (fen: string) => legalMoves(parseFen(fen, N)).map(moveUci).sort();
    expect(list(START_D)).toEqual(list(START_D.replace('S', 'Q')));
    expect(list(START_D)).toContain('d2h6');
  });
  it('keeps its disguise on pawn moves and drops it on queen moves', () => {
    const quiet = play(['d2d4']);
    expect(board(quiet)).toContain('/3S4/');
    expect(quiet.plies[0]).toMatchObject({ san: 'd4', piece: 'p' });
    expect(quiet.position.ep).not.toBeNull(); // a real pawn could be taken en passant, so this can too
    const loud = play(['d2h6']);
    expect(board(loud)).not.toContain('S');
    expect(loud.plies[0].san).toBe('Qxh6');
  });
  it('a check no pawn could give exposes it, a pawn check does not', () => {
    const line = play(['d5d6'], '3k4/8/8/3S4/8/8/8/4K3 w - - 0 1');
    expect(board(line)).toContain('Q');
    expect(line.plies[0].san).toBe('Qd6+');
    const pawn = play(['d5d6'], '8/4k3/8/3S4/8/8/8/4K3 w - - 0 1');
    expect(board(pawn)).toContain('S');
    expect(pawn.plies[0].san).toBe('d6+');
  });
  it('notation never hints at it', () => {
    const g = play(['a4d4'], '7k/8/8/8/Q7/8/3S4/K7 w - - 0 1');
    expect(g.plies[0].san).toBe('Qd4+');
  });
  it('is exposed on the last rank, where a pawn would promote', () => {
    expect(board(play(['d7d8'], '8/3S3k/8/8/8/8/8/K7 w - - 0 1'))).toContain('Q');
  });
  it('can be taken en passant like a pawn', () => {
    const g = play(['d2d4', 'e4d3'], '8/7k/8/8/4p3/8/3S4/K7 w - - 0 1');
    expect(board(g)).toBe('8/7k/8/8/8/3p4/8/K7');
    expect(g.plies[1].captured).toBe('q');
  });
  it('the engine sees its own secret queen and takes yours for a pawn', () => {
    const fen = play(['d2d4']).since.fen;
    expect(disguise(fen, 'b').split(' ')[0]).toBe('rnbqkbnr/pppppqp1/7p/8/3P4/8/PPP1PPPP/RNBQKBNR');
    expect(disguise(fen).split(' ')[0]).not.toMatch(/s/i);
  });
  it('real moves are always among those the engine considers, apart from hidden checks', () => {
    const rng = seededRng(3);
    for (let game = 0; game < 15; game++) {
      const start = secretQueenStart(rng);
      const moves: string[] = [];
      let g = play([], start);
      for (let i = 0; i < 50 && !g.result; i++) {
        const seen = legalMoves(parseFen(disguise(toFen(g.position), g.position.turn), N)).map(moveUci);
        expect(seen).toEqual(expect.arrayContaining(g.legal.map(moveUci)));
        moves.push(moveUci(g.legal[Math.floor(rng() * g.legal.length)]));
        g = play(moves, start);
      }
    }
  });
});

describe('snail chess', () => {
  const sq = squareIndex;
  const play = (moves: string[], fen = SNAIL_CHESS.startFen) => replayVariant(fen, moves, SNAIL_CHESS);
  const at = (g: { position: Position }) => snails(g.position).map((s) => squareName(s.square));
  const six = ['g1f3', 'g8f6', 'g2g3', 'g7g6', 'f1g2', 'f8g7'];

  it('crawls after every third black move, straight at the enemy king', () => {
    expect(at(play(six.slice(0, 5)))).toEqual(['a4', 'a5']);
    expect(at(play(six))).toEqual(['b5', 'b4']);
    expect([0, 2, 4, 6].map((n) => crawlsIn(play(six.slice(0, n)).position))).toEqual([3, 2, 1, 3]);
  });
  it('goes around the other snail', () => {
    expect(squareName(snailStep(sq('d4'), sq('d8'), sq('d5')))).toMatch(/[ce]5/);
    expect(snailStep(sq('d7'), sq('d8'), sq('c7'))).toBe(sq('d8'));
  });
  it('crushes whatever is in the way, and its castling right', () => {
    const g = play(['e8e7'], '4k3/8/8/8/8/8/1l6/R3K2R b KQ - 5 3'.replace('4k3', '4k2L'));
    expect(g.position.castling).toBe('KQ');
    expect(at(g)).toEqual(['g7', 'c1']);
    const h = play(['e8d8'], '4k3/8/8/2L5/8/8/P6l/K6R b - - 5 3');
    expect(at(h)).toEqual(['d6', 'g1']);
    const own = play(['h7h6'], '4k3/3p3p/2L5/8/8/8/1l6/4K3 b - - 5 3');
    expect(own.destroyed[0]).toMatchObject([{ type: 'p', color: 'b' }]);
    expect(own.plies[0].san).toBe('h6🐌');
    expect(own.position.halfmove).toBe(0);
  });
  it('ends the game when it catches a king, or draws if both are caught', () => {
    expect(play(['h7h6'], '4k3/3L3p/8/8/8/8/l7/4K3 b - - 0 3').result).toMatchObject({ result: '1-0', reason: 'snail' });
    expect(play(['h7h6'], '4k3/7p/8/8/8/8/L2l4/4K3 b - - 0 3').result).toMatchObject({ result: '0-1', reason: 'snail' });
    expect(play(['h7h6'], '4k3/3L3p/8/8/8/8/3l4/4K3 b - - 0 3').result).toMatchObject({ winner: null, reason: 'snail' });
    expect(play(['e8f8'], '4k3/3L3p/8/8/8/8/l7/4K3 b - - 0 3').result).toBeNull();
  });
  it('snails are walls: no capturing, no passing, but knights jump', () => {
    const moves = (fen: string) => legalMoves(parseFen(fen, SNAIL_CHESS)).map(moveUci);
    const rook = moves('4k3/8/8/8/R1l5/8/8/L3K3 w - - 0 1');
    expect(rook).toContain('a4b4');
    expect(rook).not.toContain('a4c4');
    expect(rook).not.toContain('a4d4');
    expect(rook).not.toContain('a4a1');
    expect(moves('4k3/8/8/8/8/8/Ll6/N3K3 w - - 0 1')).toContain('a1b3');
    expect(moves(SNAIL_CHESS.startFen)).not.toContain('a2a4');
  });
  it('a move may not leave its own king in check once the snails have crawled', () => {
    // The snail on e5 shields the black king from the rook, and is about to leave.
    const p = parseFen('5k2/8/8/5l2/8/L7/7p/2K2R2 b - - 0 3', SNAIL_CHESS);
    expect(legalMoves(p).map(moveUci)).not.toContain('h2h1q');
    expect(legalMoves({ ...p, fullmove: 1 }).map(moveUci)).toContain('h2h1q');
  });
  it('knows when a king is running out of squares', () => {
    // Boxed in by its own pawns and rook, with the snail about to arrive.
    const boxed = parseFen('6k1/8/8/8/8/L7/5lPP/5R1K w - - 0 3', SNAIL_CHESS);
    expect(refuges(boxed, 'w')[0]).toBe(1); // stays on h1: the snail takes g1 first
    expect(refuges(boxed, 'w')).toEqual([1, 0]);
    // A hole for the king is the cure.
    expect(refuges(parseFen('6k1/8/8/8/8/L6P/5lP1/5R1K w - - 0 3', SNAIL_CHESS), 'w')).toHaveLength(4);
    expect(refuges(play([]).position, 'w')[0]).toBe(1);
  });
  it('searches every move briefly, then the best few deeply', async () => {
    const calls: { depth: number; only: string[] }[] = [];
    const search = async (s: { depth: number; multiPv: number; only: string[] }) => {
      calls.push(s);
      return s.only.map((move) => ({ move, score: { type: 'cp', value: 0 } })) as never;
    };
    const start = play([]).position;
    expect(await searchWithSnails(start, 12, 2, search)).toHaveLength(2);
    expect(calls.map((c) => [c.depth, c.only.length])).toEqual([[6, 19], [12, 6]]);
    expect(await searchWithSnails(start, 12, 2, async () => null)).toBeNull();
  });
  it('Stockfish steps out of the way, and takes a sure catch', () => {
    const run = snailPlan(parseFen('4k3/3L3p/8/8/8/8/l7/4K3 b - - 0 3', SNAIL_CHESS));
    expect(run.moves.every((m) => m.startsWith('e8'))).toBe(true);
    // White's king is next to the snail and Black decides nothing more: any move wins.
    const p = parseFen('7k/7p/8/8/8/L7/3l4/4K3 b - - 0 3', SNAIL_CHESS);
    expect(snailPlan(p).moves).toEqual(expect.arrayContaining(['h7h6']));
    const lines = [{ move: 'h7h6', score: { type: 'cp', value: 10 } }, { move: 'e8f8', score: { type: 'cp', value: 0 } }] as never;
    expect(run.rescore(lines)[0].move).toBe('e8f8');
  });
});

describe('wildebeest', () => {
  it('moves like a knight or one square longer, over anything', () => {
    const to = legalMoves(parseFen(WILDEBEEST.startFen, WILDEBEEST)).map(moveUci).filter((m) => m.startsWith('b1'));
    expect(to.sort()).toEqual(['b1a3', 'b1a4', 'b1c3', 'b1c4']);
    expect(legalMoves(parseFen('7k/8/8/8/3W4/8/8/K7 w - - 0 1', WILDEBEEST)).filter((m) => m.piece === 'w')).toHaveLength(16);
  });
  it('gives check from three squares away', () => {
    expect(replayVariant('4k3/8/8/8/8/8/8/K1W5 w - - 0 1', ['c1d4', 'e8f7', 'd4e6'], WILDEBEEST).plies[2].san).toBe('We6');
    expect(replayVariant('4k3/8/8/8/8/2W5/8/K7 w - - 0 1', ['c3d5'], WILDEBEEST).plies[0].san).toBe('Wd5+');
  });
});

describe('atomic', () => {
  const play = (fen: string, moves: string[]) => replayVariant(fen, moves, ATOMIC);
  const board = (g: { position: Position }) => toFen(g.position).split(' ')[0];

  it('a capture takes its neighbours but not pawns', () => {
    const g = play('k7/8/2npr3/3p4/4P3/8/8/K7 w - - 5 1', ['e4d5']);
    expect(board(g)).toBe('k7/8/3p4/8/8/8/8/K7');
    expect(g.plies[0].san).toBe('exd5💥');
    expect(g.destroyed[0].map((d) => d.type).sort()).toEqual(['n', 'p', 'p', 'r']);
    expect(g.bangs).toEqual([{ boom: 'd5' }]);
    expect(toFen(g.landed!)).toContain('2npr3/3P4');
  });
  it('blowing up the king wins', () => {
    const g = play('rnbqkbnr/ppp2ppp/8/4p3/8/3Q4/PPP1PPPP/RNB1KBNR w KQkq - 0 1', ['d3d8']);
    expect(g.result).toMatchObject({ result: '1-0', reason: 'explosion' });
    expect(g.position.castling).toBe('KQ');
    expect(g.legal).toEqual([]);
  });
  it('kings cannot capture, or be blown up by their own side', () => {
    const ucis = legalMoves(parseFen('7k/8/8/8/8/8/3pp3/R2K3R w - - 0 1', ATOMIC)).map(moveUci);
    expect(ucis.filter((m) => /d1[de]2/.test(m))).toEqual([]);
  });
  it('no check while kings touch', () => {
    expect(inCheck(parseFen('8/8/8/3kK2r/8/8/8/8 w - - 0 1', ATOMIC))).toBe(false);
    expect(inCheck(parseFen('8/8/2k5/4K2r/8/8/8/8 w - - 0 1', ATOMIC))).toBe(true);
  });
});

describe('meteors', () => {
  const play = (moves: string[], fen = NORMAL) => replayVariant(fen, moves, METEORS);

  it('destroys what it hits', () => {
    const g = play(['e2e4@d7']);
    expect(toFen(g.position)).toBe('rnbqkbnr/ppp1pppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
    expect(g.destroyed[0]).toMatchObject([{ type: 'p', color: 'b' }]);
    expect(g.plies[0]).toMatchObject({ san: 'e4☄️', uci: 'e2e4' });
    expect(g.since).toEqual({ fen: toFen(g.position), moves: [] });
    // Right on the pawn that just moved: nothing left to take en passant.
    expect(play(['e2e4@e4']).position.ep).toBeNull();
    expect(play(['e2e4@d5']).destroyed[0]).toEqual([]);
  });
  it('never hits back ranks or kings, or leaves the mover in check', () => {
    expect(() => play(['e2e4@d8'])).toThrow();
    expect(() => play(['h2h3@d3'], '7k/8/8/8/8/3K4/7P/8 w - - 0 1')).toThrow();
    expect(() => play(['h2h3@e2'], '4r2k/8/8/8/8/8/4P2P/4K3 w - - 0 1')).toThrow();
    // Opening a line on the player to move is allowed.
    expect(play(['h2h3@e7'], '4k3/4p3/8/8/8/8/7P/K3R3 w - - 0 1').plies[0].san).toBe('h3☄️+');
  });
  it('falls every 2 to 3 moves, on every square it can', () => {
    const rng = seededRng(7);
    const gaps: number[] = [];
    const hit = new Set<string>();
    for (let game = 0; game < 60; game++) {
      const moves: string[] = [];
      let g = play([]);
      let last = 0;
      while (!g.result && moves.length < 40) {
        const m = watchSky(g, moveUci(g.legal[Math.floor(rng() * g.legal.length)]), rng);
        moves.push(m);
        g = play(moves);
        if (!m.includes('@')) continue;
        gaps.push(moves.length - last);
        last = moves.length;
        hit.add(m.split('@')[1]);
      }
    }
    expect([Math.min(...gaps), Math.max(...gaps)]).toEqual(METEOR_GAP);
    for (const gap of [4, 5, 6]) expect(gaps.filter((x) => x === gap).length / gaps.length).toBeCloseTo(1 / 3, 1);
    expect(hit.size).toBe(48);
  });
});

/** Kings, a few of everything, and sometimes snails, thrown on the board. */
function randomSetup(rng: () => number, rules: CustomRules) {
  const board: string[] = Array(64).fill('1');
  const put = (letter: string) => {
    const pawn = letter.toLowerCase() === 'p';
    const square = Math.floor(rng() * 64);
    if (board[square] === '1' && !(pawn && (square < 8 || square > 55))) board[square] = letter;
    else put(letter);
  };
  ['K', 'k'].forEach(put);
  if (rng() < 0.7) put('L');
  if (rng() < 0.7) put('l');
  const n = 4 + Math.floor(rng() * 14);
  for (let i = 0; i < n; i++) {
    const letter = 'pppnbrqfw'[Math.floor(rng() * 9)];
    put(rng() < 0.5 ? letter : letter.toUpperCase());
  }
  const rows = Array.from({ length: 8 }, (_, r) => board.slice(r * 8, r * 8 + 8).join('')).join('/');
  const variant = customVariant({ board: rows, rules });
  return { fen: variant.startFen, variant };
}

describe('playground', () => {
  it('works out castling from where kings and rooks stand', () => {
    expect(customFen(START_BOARD)).toBe(NORMAL);
    expect(customFen('r3k3/8/8/8/8/8/8/4K2R')).toContain(' w Kq - ');
    expect(customFen('4k3/8/8/8/8/8/8/R2K3R')).toContain(' w - - ');
  });
  it('explains what is wrong with a board', () => {
    const problem = (board: string, rules: Partial<CustomRules> = {}) => setupProblem({ board, rules: { ...NEW_SETUP.rules, ...rules } });
    expect(problem(START_BOARD)).toBeNull();
    expect(problem('8/8/8/8/8/8/8/4K3')).toMatch(/Black needs a king/);
    expect(problem('4k3/8/8/8/8/8/8/K3K3')).toMatch(/only have one king/);
    expect(problem('4k3/8/8/8/8/8/8/P3K3')).toMatch(/Pawns/);
    expect(problem('4k3/8/8/8/8/8/8/K3R3')).toMatch(/right away/);
    expect(problem(KINGS_ONLY)).toMatch(/Nobody/);
    expect(problem('4k3/8/8/8/8/8/LL6/K7')).toMatch(/one snail/);
    expect(problem('8/8/8/3kK3/8/8/8/Q7')).toMatch(/right away/);
    expect(problem('8/8/8/3kK3/8/8/8/Q7', { atomic: true })).toBeNull();
  });
  it('edits the board', () => {
    expect(placePiece(KINGS_ONLY, 'd4', 'F')).toBe('4k3/8/8/8/3F4/8/8/4K3');
    expect(placePiece(KINGS_ONLY, 'd4', 'K')).toBe('4k3/8/8/8/3K4/8/8/8');
    expect(placePiece('4k3/8/8/8/3F4/8/8/4K3', 'd4', null)).toBe(KINGS_ONLY);
    expect(mirrored('4k3/pppppppp/8/8/8/8/PPPPPPPP/RFBQKBWR')).toBe('rfbqkbwr/pppppppp/8/8/8/8/PPPPPPPP/RFBQKBWR');
    expect(isSetup(NEW_SETUP)).toBe(true);
    for (const board of ['', '9/8/8/8/8/8/8/8', 'x7/8/8/8/8/8/8/8', '8/8/8/8/8/8/8']) expect(isSetup({ ...NEW_SETUP, board })).toBe(false);
    expect(isSetup(null)).toBe(false);
  });
  it('is rebuilt from a saved game', () => {
    const v = variantOf({ variant: 'custom', custom: { board: 'rfbqkbwr/pppppppp/8/8/8/8/PPPPPPPP/RFBQKBWR', rules: { atomic: true, meteors: true, roulette: false } } })!;
    expect(v).toMatchObject({ name: 'Custom · Atomic + Meteors', engineId: 'customatomic', noTakeBack: true, snails: false });
    expect(variantOf({ variant: 'frogs' })).toBe(FROGS);
    expect(variantOf({})).toBeUndefined();
  });
  it('snails survive explosions and meteors', () => {
    const v = customVariant({ board: '4k3/8/8/3pl3/4P3/8/8/4K3', rules: { atomic: true, meteors: true, roulette: false } });
    const g = replayVariant(v.startFen, ['e4d5'], v);
    expect(toFen(g.position)).toContain('4l3');
    expect(() => replayVariant(v.startFen, ['e4d5@e5'], v)).toThrow();
  });
  it('every rule at once still makes complete, replayable games', () => {
    const rng = seededRng(5);
    const reasons = new Set<string>();
    let both = 0;
    for (let i = 0; i < 60; i++) {
      const { fen, variant } = randomSetup(rng, { atomic: true, meteors: true, roulette: true });
      if (setupProblem({ board: fen.split(' ')[0], rules: { atomic: true, meteors: true, roulette: true } })) continue;
      const moves: string[] = [];
      let g = replayVariant(fen, moves, variant);
      while (!g.result && moves.length < 80) {
        const m = watchSky(g, pullTrigger(g, moveUci(g.legal[Math.floor(rng() * g.legal.length)]), rng), rng);
        if (/\*@/.test(m)) both++;
        moves.push(m);
        g = replayVariant(fen, moves, variant);
        // Whoever just moved is never left in check.
        if (!g.result) expect(inCheck(g.position, g.position.turn === 'w' ? 'b' : 'w')).toBe(false);
      }
      reasons.add(g.result?.reason ?? 'unfinished');
    }
    expect(both).toBeGreaterThan(5);
    expect(reasons.size).toBeGreaterThan(3);
  });
});

describe('agrees with the engine', () => {
  const out: string[] = [];
  let run: (cmd: string) => void;

  beforeAll(async () => {
    // The engine binds console.log when it loads.
    const log = console.log;
    console.log = (l: string) => void out.push(l);
    const engine = createRequire(import.meta.url)('../vendor/fairy-ply/fairy-ply.js');
    console.log = log;
    await new Promise<void>((resolve) => {
      engine.onRuntimeInitialized = () => setTimeout(resolve, 0);
    });
    run = engine.cwrap('uci_command', null, ['string']);
  });

  it.each([
    [FROGS, START, 3],
    [FROGS, 'r3k2r/pp2fppp/8/2ppP3/1b1P4/2F5/PP3PPP/R3K2R w KQkq d6 0 10', 3],
    [FROGS, 'r3k3/1P4Pf/8/8/2pP4/8/4F3/R3K2R b KQq d3 0 1', 3],
    [FROGS, '4k3/4r3/8/q6b/8/8/3FF3/3QK3 w - - 0 1', 3],
    [WILDEBEEST, WILDEBEEST.startFen, 3],
    [WILDEBEEST, 'r3k2r/1P2wppp/8/2ppP3/1b1P4/2W5/PP3PpP/R3K2R w KQkq d6 0 10', 3],
    [ATOMIC, ATOMIC.startFen, 3],
    [ATOMIC, 'r3k2r/pp2nppp/8/2ppP3/1b1P4/2N5/PP3PPP/R3K2R w KQkq d6 0 10', 3],
    [ATOMIC, '8/8/8/3kK3/8/3r4/4P3/Q6r w - - 0 1', 3],
    [ATOMIC, 'rnb1kbnr/ppp2ppp/8/3pp3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4', 3],
    [ATOMIC, 'r3k2r/pP3p1p/8/8/4Pp2/5q2/PP4PP/R3K2R b KQkq e3 0 3', 3],
    [SNAIL_CHESS, SNAIL_CHESS.startFen, 3],
    [SNAIL_CHESS, 'r3k2r/pp2nppp/8/2ppP3/1b1P4/2Nl4/PPL2PPP/R3K2R w KQkq d6 0 10', 3],
    [SNAIL_CHESS, 'r3k2r/pP3p1p/5L2/3l4/2bpP3/8/PP3PPP/R2QK2R b KQkq e3 0 10', 2],
    [SNAIL_CHESS, '4k3/4r3/8/4L3/8/3l4/3P4/3QK3 w - - 0 1', 3],
    // Through a crawl: crushing, castling rights, en passant, snails that meet.
    [SNAIL_CHESS, 'r3k2r/pp2nppp/8/2ppP3/1b1P4/2Nl4/PPL2PPP/R3K2R w KQkq d6 0 3', 3],
    [SNAIL_CHESS, 'r3k2r/p2p1p1p/2L5/8/4P3/2l5/PP3PPP/R2QK2R b KQkq - 0 3', 3],
    [SNAIL_CHESS, '4k3/pppp4/8/4P3/3L4/3l4/3P4/3QK2R b K - 0 6', 3],
    [SNAIL_CHESS, 'r3k2r/8/8/2L5/8/8/1l6/R3K2R w KQkq - 0 3', 2],
    [FOG_OF_WAR, NORMAL, 3],
    [FOG_OF_WAR, '4k3/8/8/8/8/8/4r3/R3K2R w KQ - 0 1', 1],
    [FOG_OF_WAR, 'r3k2r/pp2nppp/8/2ppP3/1b1P4/2N5/PP3PPP/R3K2R w KQkq d6 0 10', 2],
  ])('$id %s', (variant, fen, depth) => {
    out.length = 0;
    run(`setoption name UCI_Variant value ${variant.id}`);
    run(`position fen ${fen}`);
    run(`go perft ${depth}`);
    const nodes = Number(out.join('\n').match(/Nodes searched: (\d+)/)?.[1]);
    expect(perft(parseFen(fen, variant), depth)).toBe(nodes);
  });

  it.each([false, true])('on random playground boards (atomic: %s)', (atomic) => {
    const rng = seededRng(atomic ? 11 : 12);
    const wrong: string[] = [];
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      const { fen, variant } = randomSetup(rng, { ...NEW_SETUP.rules, atomic });
      // White moving, and Black making the move after which the snails crawl.
      for (const [turn, move] of [['w', 2], ['b', 3]] as const) {
        const start = fen.replace(' w ', ` ${turn} `).replace(/1$/, String(move));
        const p = parseFen(start, variant);
        if (inCheck(p, turn === 'w' ? 'b' : 'w')) continue;
        out.length = 0;
        run(`setoption name UCI_Variant value ${variant.engineId}`);
        run(`position fen ${start}`);
        run('go perft 2');
        const nodes = Number(out.join('\n').match(/Nodes searched: (\d+)/)?.[1]);
        checked++;
        const mine = perft(p, 2);
        if (mine !== nodes) wrong.push(`${start}: engine ${nodes}, rules ${mine}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(checked).toBeGreaterThan(300);
  }, 30_000);
});
