import { describe, expect, it } from 'vitest';
import { kingSquare, piecesOf } from '../src/ui/Board';
import { LANDS, lean, pose } from '../src/ui/board3d/topple';

describe('a checkmated king', () => {
  it('wobbles, falls and stays down', () => {
    expect(lean(-1)).toBe(0);
    expect(lean(LANDS)).toBeCloseTo(1);
    expect(lean(1)).toBe(1);
    const all = Array.from({ length: 101 }, (_, i) => lean(i / 100));
    expect(Math.max(...all)).toBeLessThanOrEqual(1);
    expect(Math.min(...all)).toBeGreaterThan(-0.12);
    for (let i = 1; i < all.length; i++) expect(Math.abs(all[i] - all[i - 1])).toBeLessThan(0.12);
  });

  it('never sinks into the board and ends up across its own square', () => {
    const [height, radius] = [1.3, 0.36];
    expect(pose(0, height, radius)).toMatchObject({ y: 0, angle: 0 });
    for (let a = -0.11; a <= 1; a += 0.01) {
      const p = pose(a, height, radius);
      // The two ends of the foot.
      for (const end of [-radius, radius]) expect(p.y - end * Math.sin(p.angle)).toBeGreaterThan(-1e-9);
    }
    const down = pose(1, height, radius);
    const head = down.x + height * Math.sin(down.angle);
    expect(Math.abs(down.x + head) / 2).toBeLessThan(0.08);
  });

  it('is the one of the side to move', () => {
    const pieces = piecesOf('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(kingSquare(pieces, 'white')).toBe('e1');
    expect(kingSquare(pieces, 'black')).toBe('e8');
  });
});
