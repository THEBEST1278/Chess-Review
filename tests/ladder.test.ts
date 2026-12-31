import { describe, expect, it } from 'vitest';
import { personaById, PERSONAS, REMATCHES } from '../src/config/personas';
import { summarize } from '../src/lib/backup';
import { beatenOf, isOpen, keyTo, nextRival, rematchesOpen } from '../src/lib/ladder';
import type { Trophies } from '../src/lib/persona';

const won = (list: { id: string }[], clean = true): Trophies => Object.fromEntries(list.map((p) => [p.id, { wins: 1, clean }]));
const open = (t: Trophies) => PERSONAS.filter((p) => isOpen(t, p)).length;

describe('ladder', () => {
  it('starts with one and opens the next with each win', () => {
    expect(open({})).toBe(1);
    PERSONAS.forEach((_, i) => expect(open(won(PERSONAS.slice(0, i)))).toBe(i + 1));
    expect(open(won(PERSONAS))).toBe(8);
    expect(keyTo(PERSONAS[3])).toBe(PERSONAS[2]);
  });
  it('keeps everything open up to a win from before there was a ladder', () => {
    const t = won([PERSONAS[4]]);
    expect(open(t)).toBe(6);
    expect(nextRival(t)).toBe(PERSONAS[0]);
  });
  it('ignores entries without a win', () => expect(open({ [PERSONAS[2].id]: { wins: 0, clean: false } })).toBe(1));
  it('opens the rematches once all are beaten, and not before', () => {
    expect(rematchesOpen(won(PERSONAS.slice(1)))).toBe(false);
    expect(isOpen(won(PERSONAS.slice(1)), REMATCHES[0])).toBe(false);
    expect(REMATCHES.every((p) => isOpen(won(PERSONAS), p))).toBe(true);
  });
  it('suggests the ladder, then rematches, then those beaten with take-backs, then the last', () => {
    expect(nextRival({})).toBe(PERSONAS[0]);
    expect(nextRival(won(PERSONAS.slice(0, 3), false))).toBe(PERSONAS[3]);
    expect(nextRival(won(PERSONAS, false))).toBe(REMATCHES[0]);
    const all = won([...PERSONAS, ...REMATCHES]);
    expect(nextRival({ ...all, pip: { wins: 1, clean: false } }).id).toBe('pip');
    expect(nextRival(all)).toBe(REMATCHES[7]);
  });
  it('has a stronger version of everyone, found by id', () => {
    REMATCHES.forEach((r, i) => {
      const p = PERSONAS[i];
      expect(personaById(r.id)).toBe(r);
      expect(r).toMatchObject({ of: p.id, style: p.style, slip: 0 });
      expect(r.depth).toBeGreaterThan(p.depth);
      expect(r.maxLoss).toBeLessThan(p.maxLoss);
    });
  });
  it('counts both rounds apart, in backups too', () => {
    const t = won([PERSONAS[0], PERSONAS[1], REMATCHES[0]]);
    expect([beatenOf(t, PERSONAS), beatenOf(t, REMATCHES)]).toEqual([2, 1]);
    expect(summarize({ personaWins: t, daily: { best: 6 } })).toMatchObject({ beaten: 2, rematches: 1, streak: 6 });
  });
});
