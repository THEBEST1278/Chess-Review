import { describe, expect, it } from 'vitest';
import { PERSONAS } from '../src/config/personas';
import { greeting, nextRival } from '../src/ui/Dashboard';

describe('home screen', () => {
  it('greets by the time of day', () => {
    expect([2, 5, 11, 12, 17, 18, 23].map(greeting)).toEqual(['Still up?', 'Good morning', 'Good morning', 'Good afternoon', 'Good afternoon', 'Good evening', 'Good evening']);
  });
  it('suggests the first character not beaten, then the ones beaten with help, then the last', () => {
    const [a, b, c] = PERSONAS;
    expect(nextRival({})).toBe(a);
    expect(nextRival({ [a.id]: { wins: 1, clean: false }, [b.id]: { wins: 2, clean: true } })).toBe(c);
    const all = Object.fromEntries(PERSONAS.map((p) => [p.id, { wins: 1, clean: p !== b }]));
    expect(nextRival(all)).toBe(b);
    expect(nextRival({ ...all, [b.id]: { wins: 1, clean: true } })).toBe(PERSONAS.at(-1));
  });
});
