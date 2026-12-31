import { describe, expect, it } from 'vitest';
import { foggedMaterial, materialOf } from '../src/lib/captured';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('material counter', () => {
  it('starts even', () => expect(materialOf(START, START)).toEqual({ taken: { w: [], b: [] }, lead: 0 }));
  it('lists what each side took, cheapest first', () => {
    expect(materialOf(START, 'rnb1kbnr/ppp1pppp/8/8/8/8/PPPPPPPP/R1BQKBNR w - - 0 1')).toEqual({ taken: { w: ['p', 'q'], b: ['n'] }, lead: 7 });
  });
  it('does not call a promoted pawn captured', () => {
    expect(materialOf(START, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPP1/RNBQKBNRQ w - - 0 1')).toEqual({ taken: { w: [], b: [] }, lead: 8 });
  });
  it('counts variant pieces, but not snails and secret queens', () => {
    expect(materialOf('4k3/8/8/8/8/8/8/FWL1K3 w - - 0 1', '4k3/8/8/8/8/8/8/F3K3 w - - 0 1')).toEqual({ taken: { w: [], b: ['w'] }, lead: 2 });
    expect(materialOf('4k3/s7/8/8/8/8/P7/4K3 w - - 0 1', '4k3/s7/8/8/8/8/P7/4K3 w - - 0 1').lead).toBe(0);
  });
  it('shows who has more when a custom board is not even', () => {
    expect(materialOf('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1', '4k3/8/8/8/8/8/8/Q3K3 w - - 0 1')).toEqual({ taken: { w: [], b: [] }, lead: 9 });
  });
  it('keeps enemy promotions secret in the fog', () => {
    const fen = 'rnbqkbnr/ppppppp1/8/8/8/8/PPPPPPPP/RNBQKBNq w - - 0 1';
    const plies = [{ color: 'b' as const, from: 'g2', to: 'h1', captured: 'r', promotion: 'q' }];
    expect(materialOf(START, fen.replace('NBNq', 'NBNq')).lead).toBeLessThan(-10);
    const seen = foggedMaterial(START, fen, plies, 'w');
    expect(seen).toEqual({ taken: { w: [], b: ['r'] }, lead: -5 });
    const after = foggedMaterial(START, START, [...plies, { color: 'w', from: 'h2', to: 'h1', captured: 'q' }], 'w');
    expect(after.taken.w).toEqual(['p']);
  });
});
