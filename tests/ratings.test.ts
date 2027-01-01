import { describe, expect, it } from 'vitest';
import { DAY_MS, inRange, rangesFor, ratingTicks, readHistory } from '../src/lib/ratings';

const today = Date.UTC(2026, 11, 31);
const ago = (days: number, rating: number) => ({ at: today - days * DAY_MS, rating });

describe('rating history', () => {
  it('is read as Lichess sends it, with months from 0', () => {
    const text = JSON.stringify([{ name: 'Rapid', points: [[2026, 11, 30, 1510], [2026, 10, 1, 1500]] }, { name: 'Bullet', points: [] }, { name: 'Chess960', points: [[2026, 0, 1, 1400]] }]);
    expect(readHistory(text)).toEqual({ rapid: [{ at: Date.UTC(2026, 10, 1), rating: 1500 }, { at: Date.UTC(2026, 11, 30), rating: 1510 }] });
  });
  it('survives nonsense', () => expect(['', '{}', '[null, {"name":"Rapid"}]', '[{"name":"Rapid","points":[[1],["a",1,2,3]]}]'].map(readHistory)).toEqual([{}, {}, {}, {}]));
});

describe('the line to draw', () => {
  const points = [ago(400, 1400), ago(100, 1450), ago(10, 1500), ago(0, 1490)];
  it('starts with the rating you came in with and ends with the one you have', () => {
    expect(inRange(points, 'month', today, { rating: 1505, games: 9, unsure: false })).toEqual([ago(30, 1450), ago(10, 1500), ago(0, 1505)]);
    expect(inRange(points, 'all', today)).toEqual(points);
  });
  it('offers only ranges that differ', () => {
    expect([rangesFor(points, today), rangesFor(points.slice(1), today), rangesFor(points.slice(2), today)]).toEqual([['month', 'year', 'all'], ['month', 'all'], ['all']]);
  });
  it('gets a few round lines around it', () => {
    expect(ratingTicks([1493, 1507])).toEqual([1490, 1500, 1510]);
    expect(ratingTicks([1500])).toEqual([1500, 1510]);
    for (const r of [[800, 2100], [1433, 1561], [1, 2]]) {
      const t = ratingTicks(r);
      expect(t.length).toBeLessThan(7);
      expect(t[0] <= r[0] && t[t.length - 1] >= r[1]).toBe(true);
    }
  });
});
