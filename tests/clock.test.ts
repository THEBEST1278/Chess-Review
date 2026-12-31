import { describe, expect, it } from 'vitest';
import { PERSONAS } from '../src/config/personas';
import { seededRng } from '../src/lib/botpick';
import { canWin, newClock, readClock, searchMs, thinkMs, timeoutResult } from '../src/lib/clock';
import { buildPlayPgn, describeFriendResult, describeResult } from '../src/lib/play';
import { botLevel } from '../src/config/play';
import { parseGame } from '../src/lib/pgn';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('clocks', () => {
  it('start full, and there is none for 0 or odd numbers', () => {
    expect(newClock(3)).toEqual({ minutes: 3, left: { w: 180_000, b: 180_000 } });
    expect([newClock(0), newClock(7), newClock(NaN)]).toEqual([undefined, undefined, undefined]);
  });
  it('are read back safely', () => {
    expect(readClock({ minutes: 5, left: { w: 1234, b: -5 } })).toEqual({ minutes: 5, left: { w: 1234, b: 0 } });
    expect(readClock({ minutes: 5, left: null } as never)).toEqual(newClock(5));
    expect(readClock({ minutes: 3, left: { w: 9e9, b: 1 } })!.left.w).toBe(180_000);
    expect(readClock(undefined)).toBeUndefined();
  });
  it('running out loses, unless the other side could never win', () => {
    expect(timeoutResult(START, 'w')).toEqual({ result: '0-1', winner: 'b', reason: 'timeout' });
    expect(timeoutResult('4k3/8/8/8/8/8/PPPP4/3QK3 w - - 0 1', 'w')).toMatchObject({ winner: null, result: '1/2-1/2' });
    expect(['4k3/8/8/8/8/8/8/3NK3', '4k3/8/8/8/8/8/8/2BNK3', '4k3/8/8/8/8/8/P7/4K3'].map((f) => canWin(f, 'w'))).toEqual([false, true, true]);
  });
  it('say what happened, in the PGN too', () => {
    const lost = timeoutResult(START, 'w');
    expect(describeResult(lost, 'w', 'Blaze')).toBe('You ran out of time');
    expect(describeResult(lost, 'b', 'Blaze')).toBe('Blaze ran out of time');
    expect(describeFriendResult(lost, { w: 'Ana', b: 'Ben' })).toBe('Ana ran out of time');
    const pgn = buildPlayPgn({ moves: ['e2e4', 'e7e5'], userColor: 'w', level: botLevel(3), result: lost });
    expect(parseGame(pgn).headers).toMatchObject({ Result: '0-1', Termination: 'You ran out of time' });
  });
});

describe('thinking on the clock', () => {
  const average = (id: string, minutes = 5) => {
    const rng = seededRng(3);
    const style = PERSONAS.find((p) => p.id === id)!.style;
    return Array.from({ length: 200 }, () => thinkMs(newClock(minutes)!, 'b', style, 20, rng)).reduce((a, b) => a + b) / 200;
  };
  it('is quick for Blaze and slow for Rocky', () => {
    expect(average('rocky')).toBeGreaterThan(average('blaze') * 4);
    expect(average('rocky', 10)).toBeLessThan(12_001);
  });
  it.each(PERSONAS.map((p) => [p.id, p.style] as const))('%s gets through 100 moves of a 3 minute game', (_, style) => {
    const rng = seededRng(5);
    const clock = newClock(3)!;
    for (let i = 0; i < 100; i++) clock.left.b -= thinkMs(clock, 'b', style, 20, rng);
    expect(clock.left.b).toBeGreaterThan(0);
  });
  it('is instant without a choice, and leaves time for the move', () => {
    const clock = { minutes: 3, left: { w: 1, b: 2000 } };
    expect(thinkMs(newClock(10)!, 'b', 'solid', 1, () => 1)).toBe(450);
    expect(thinkMs(clock, 'b', 'solid', 20, () => 1)).toBeLessThan(150);
    expect(searchMs(2000)).toBe(200);
  });
});
