import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { seededRng } from '../src/lib/botpick';
import { FOG_OF_WAR, FROGS, SECRET_QUEEN } from '../src/config/variants';
import { foggedSan, foggedView, guessPosition, visibleSquares, vote } from '../src/lib/fog';
import {
  applyMove,
  disguise,
  legalMoves,
  moveUci,
  parseFen as parse,
  pseudoMoves,
  pullTrigger,
  replayVariant as replay,
  secretQueenStart,
  squareName,
  toFen,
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
});
