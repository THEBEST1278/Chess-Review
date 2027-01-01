import { describe, expect, it } from 'vitest';
import ratings from '../data/guess/ratings.json';
import { FAMOUS_GAMES } from '../src/config/famousGames';
import { famousById, famousPlies, gradeOf, guessesOf, judgeGuess, percentOf, plyLabel, pointsOf, readBest, readRun, verdictsOf } from '../src/lib/guess';

describe('the famous games', () => {
  it('have their own ids and only legal moves', () => {
    expect(new Set(FAMOUS_GAMES.map((g) => g.id)).size).toBe(FAMOUS_GAMES.length);
    for (const g of FAMOUS_GAMES) expect(famousPlies(g).map((p) => p.san).join(' '), g.id).toBe(g.moves);
  });
  it('have notes only on moves that are guessed', () => {
    for (const g of FAMOUS_GAMES) {
      const plies = famousPlies(g);
      const labels = guessesOf(g, plies).map((i) => plyLabel(plies[i]).replace(/#$/, ''));
      for (const note of Object.keys(g.notes)) expect(labels.concat(labels.map((l) => l.replace('+', ''))), g.id).toContain(note);
    }
  });
  it('have a rating for every guess, the move of the game included', () => {
    for (const g of FAMOUS_GAMES) {
      const plies = famousPlies(g);
      const at = guessesOf(g, plies);
      expect(at.length, g.id).toBe(g.to - g.from + 1);
      const rows = (ratings as Record<string, string[]>)[g.id];
      expect(rows?.length, g.id).toBe(at.length);
      rows.forEach((row, i) => expect(row.split(' '), `${g.id} ${plyLabel(plies[at[i]])}`).toContain(plies[at[i]].uci));
    }
  });
});

describe('judging a guess', () => {
  const row = 'a2a4 250 b2b4 60 c2c4 40 d2d4 -30 e2e4 -60';
  it('compares it with the move of the game', () => {
    expect(['c2c4', 'a2a4', 'b2b4', 'd2d4', 'e2e4', 'h2h4'].map((m) => judgeGuess(row, 'c2c4', m))).toEqual(['same', 'better', 'equal', 'good', 'miss', 'miss']);
  });
  it('takes any mate for as good, but not a big lead instead of mate', () => {
    expect(judgeGuess('a1a8 9999 b1b8 9997 c1c8 2500', 'a1a8', 'b1b8')).toBe('equal');
    expect(judgeGuess('a1a8 9999 b1b8 9997 c1c8 2500', 'a1a8', 'c1c8')).toBe('good');
  });
  it('does not split hairs when the game is won anyway', () => expect(judgeGuess('a1a8 2600 b1b8 1300', 'a1a8', 'b1b8')).toBe('equal'));
});

describe('the score', () => {
  it('adds up, and a move that was given up is a miss', () => {
    const g = famousById('reti')!;
    const plies = famousPlies(g);
    const at = guessesOf(g, plies);
    const all = verdictsOf(ratings.reti, plies, at, at.map((i) => plies[i].uci));
    expect([pointsOf(all), percentOf(all, at.length), gradeOf(100)]).toEqual([21, 100, 'Just like the real thing!']);
    expect(verdictsOf(ratings.reti, plies, at, [''])).toEqual(['miss']);
    expect(gradeOf(0)).toBeTruthy();
  });
  it('only reads what makes sense', () => {
    expect(readRun({ id: 'reti', guesses: ['d1d3', ''] })).toEqual({ id: 'reti', guesses: ['d1d3', ''] });
    expect([null, {}, { id: 'nope', guesses: [] }, { id: 'reti', guesses: [1] }, { id: 'reti', guesses: Array(8).fill('') }].map(readRun)).toEqual([null, null, null, null, null]);
    expect(readBest({ reti: 80, nope: 10, opera: 101, tal: 'x' })).toEqual({ reti: 80 });
  });
});
