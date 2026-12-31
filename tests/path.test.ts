import { describe, expect, it } from 'vitest';
import { PERSONAS, REMATCHES } from '../src/config/personas';
import { pointAt, ROAD, ROAD_LENGTH, stepsOf, STOPS, TILES, waitAt } from '../src/lib/path';

const won = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, { wins: 1, clean: true }]));

describe('the road', () => {
  it('has no gaps or jumps and stays in the picture', () => {
    for (let s = 0; s < ROAD_LENGTH; s++) {
      const [a, b] = [pointAt(s), pointAt(s + 1)];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(1, 1);
    }
    for (const t of TILES) expect(t.x > 6 && t.x < ROAD.width - 6 && t.y > 6 && t.y < ROAD.height - 6).toBe(true);
  });
  it('winds up in three rows of three', () => {
    const at = STOPS.map(pointAt).map((p) => [Math.round(p.x), Math.round(p.y)]);
    expect(at.map(([x]) => x)).toEqual([90, 190, 290, 290, 190, 90, 90, 190, 290]);
    expect(new Set(at.map(([, y]) => y)).size).toBe(3);
  });
  it('puts the pawn before the next opponent, further with every win', () => {
    const spots = Array.from({ length: 9 }, (_, i) => waitAt(i));
    expect(spots[8]).toBe(ROAD_LENGTH);
    spots.slice(0, 8).forEach((s, i) => {
      expect(s).toBeLessThan(STOPS[i]);
      expect(s).toBeGreaterThan(i ? STOPS[i - 1] : 0);
    });
  });
  it('counts how far you are, stopping at the first one still to beat', () => {
    expect(stepsOf({}, PERSONAS)).toBe(0);
    expect(stepsOf(won(['dottie', 'echo', 'blaze']), PERSONAS)).toBe(2);
    expect(stepsOf(won(PERSONAS.map((p) => p.id)), PERSONAS)).toBe(8);
    expect(stepsOf(won(PERSONAS.map((p) => p.id)), REMATCHES)).toBe(0);
  });
});
