import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { personaById, PERSONAS } from '../src/config/personas';
import { seededRng } from '../src/lib/botpick';
import { addWin, moodOf, pickPersonaMove, pressure, situation, taste } from '../src/lib/persona';
import type { EngineLine } from '../src/lib/types';

const line = (move: string, value: number, type: 'cp' | 'mate' = 'cp'): EngineLine => ({ move, score: { type, value }, pv: [move], depth: 8 });
const often = (id: string, moves: string[], lines: EngineLine[], n = 400) => {
  const rng = seededRng(4);
  const { before, last } = situation(moves);
  const seen: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const m = pickPersonaMove(lines, personaById(id)!, before, last, rng);
    seen[m] = (seen[m] ?? 0) + 1 / n;
  }
  return seen;
};
const like = (style: Parameters<typeof taste>[0], fen: string, san: string) => {
  const before = new Chess(fen);
  return taste(style, before.moves({ verbose: true }).find((m) => m.san === san)!, { before });
};

describe('personas', () => {
  it('has a face-worthy set, from easy to hard', () => {
    expect(new Set(PERSONAS.map((p) => p.id)).size).toBe(PERSONAS.length);
    expect(PERSONAS.map((p) => p.stars)).toEqual([...PERSONAS.map((p) => p.stars)].sort());
    for (let i = 1; i < PERSONAS.length; i++) expect(PERSONAS[i].maxLoss).toBeLessThan(PERSONAS[i - 1].maxLoss);
  });

  it('Dottie brings the queen out', () => {
    expect(often('dottie', ['e2e4', 'e7e5'], [line('g1f3', 40), line('d1h5', -20), line('b1c3', 30)]).d1h5).toBeGreaterThan(0.8);
  });
  it('Echo copies your move when it can', () => {
    expect(often('echo', ['a2a4'], [line('e7e5', 60), line('d7d5', 60), line('a7a5', 0)]).a7a5).toBeGreaterThan(0.9);
  });
  it('Gobbles takes the pawn', () => {
    expect(often('gobbles', ['e2e4', 'd7d5'], [line('b1c3', 40), line('e4d5', 20), line('e4e5', 40)]).e4d5).toBeGreaterThan(0.7);
  });
  it('Blaze likes to aim at the king, Rocky likes to castle, Sam likes even trades', () => {
    const open = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 0 5';
    expect(like('attack', open, 'Ng5')).toBeGreaterThan(like('attack', open, 'a3'));
    expect(like('attack', open, 'Ke2')).toBeLessThan(0);
    expect(like('solid', open, 'O-O')).toBeGreaterThan(like('solid', open, 'Ng5'));
    const swap = 'rnb1kbnr/ppp2ppp/8/3qp3/8/5Q2/PPPP1PPP/RNB1KBNR w KQkq - 0 4';
    expect(like('trade', swap, 'Qxd5')).toBeGreaterThan(5);
    expect(like('trade', swap, 'Qe4')).toBeGreaterThan(like('trade', swap, 'Qc3'));
  });

  it('never gives away more than it is allowed to, slips aside', () => {
    const seen = often('baroness', [], [line('e2e4', 30), line('g2g4', -120), line('d1d1', 0)]);
    expect(seen).toEqual({ e2e4: expect.closeTo(1) });
  });
  it.each(PERSONAS.map((p) => p.id))('%s always plays a forced mate, the shortest one', (id) => {
    const moves = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'];
    expect(often(id, moves, [line('h5f7', 1, 'mate'), line('c4f7', 4, 'mate'), line('h5h7', 100)], 50)).toEqual({ h5f7: expect.closeTo(1) });
  });
  it('falls back to a legal move without engine lines', () => {
    const { before } = situation([]);
    expect(before.moves({ verbose: true }).map((m) => m.lan)).toContain(pickPersonaMove([], PERSONAS[0], before, undefined, () => 0.999));
  });
  it('counts attacks around a king', () => {
    expect(pressure(new Chess(), 'e8', 'w')).toBe(0);
    expect(pressure(new Chess('4k3/8/8/8/8/8/8/4R1K1 w - - 0 1'), 'e8', 'w')).toBeGreaterThan(0);
  });
});

describe('what they say', () => {
  const ply = (color: 'w' | 'b', san: string, captured?: string) => ({ color, san, captured });
  it('greets, reacts, and comments on the end', () => {
    expect(moodOf([], 'w')).toBe('hello');
    expect(moodOf([ply('w', 'e4'), ply('b', 'e5')], 'w')).toBeNull();
    expect(moodOf([ply('w', 'Nxc6', 'n'), ply('b', 'd6')], 'w')).toBe('lost');
    expect(moodOf([ply('w', 'e5'), ply('b', 'Bxf3', 'n')], 'w')).toBe('took');
    expect(moodOf([ply('w', 'e5'), ply('b', 'Qe1+')], 'w')).toBe('check');
    expect(moodOf([], 'w', 'w')).toBe('beaten');
    expect(moodOf([], 'w', 'b')).toBe('won');
    expect(moodOf([], 'w', null)).toBe('draw');
  });
});

describe('wins', () => {
  it('counts them, and remembers one without take-backs', () => {
    let t = addWin({}, 'pip', true);
    expect(t.pip).toEqual({ wins: 1, clean: false });
    t = addWin(t, 'pip', false);
    expect(addWin(t, 'pip', true).pip).toEqual({ wins: 3, clean: true });
  });
});
