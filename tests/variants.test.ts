import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { FROGS } from '../src/config/variants';
import { applyMove, legalMoves, moveUci, parseFen, replayVariant, toFen, type Position } from '../src/lib/variantRules';

const START = FROGS.startFen;
const NORMAL = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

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
    [START, 3],
    ['r3k2r/pp2fppp/8/2ppP3/1b1P4/2F5/PP3PPP/R3K2R w KQkq d6 0 10', 3],
    ['r3k3/1P4Pf/8/8/2pP4/8/4F3/R3K2R b KQq d3 0 1', 3],
    ['4k3/4r3/8/q6b/8/8/3FF3/3QK3 w - - 0 1', 3],
  ])('%s', (fen, depth) => {
    out.length = 0;
    run('setoption name UCI_Variant value frogs');
    run(`position fen ${fen}`);
    run(`go perft ${depth}`);
    const nodes = Number(out.join('\n').match(/Nodes searched: (\d+)/)?.[1]);
    expect(perft(parseFen(fen), depth)).toBe(nodes);
  });
});
