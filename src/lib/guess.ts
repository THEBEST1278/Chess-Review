/** Guess the move: famous games, and how good each guess was. Stockfish rated the moves beforehand (scripts/build-guess.mjs). */
import { FAMOUS_GAMES, GUESS, GUESS_GRADES, type FamousGame } from '../config/famousGames';
import { parseGame, type Ply } from './pgn';
import { winPercent } from './winprob';

/** Per game and per guess: "uci cp uci cp ...", best first. Moves that aren't there are bad ones. */
export type Ratings = Record<string, string[]>;

let loaded: Promise<Ratings> | null = null;
export function loadRatings(): Promise<Ratings> {
  loaded ??= import('../../data/guess/ratings.json').then((m) => (m.default ?? m) as Ratings);
  loaded.catch(() => (loaded = null)); // so it can be tried again
  return loaded;
}

export const famousById = (id: unknown): FamousGame | undefined => FAMOUS_GAMES.find((g) => g.id === id);

/** "Capablanca", from the full name. */
export const heroOf = (g: FamousGame): string => (g.you === 'w' ? g.white : g.black).split(' ').pop()!;

export function famousPgn(g: FamousGame): string {
  const result = g.you === 'w' ? '1-0' : '0-1';
  const tags = { Event: g.title, Site: g.place, Date: `${g.year}.??.??`, White: g.white, Black: g.black, Result: result };
  return `${Object.entries(tags).map(([k, v]) => `[${k} "${v}"]`).join('\n')}\n\n${g.moves} ${result}`;
}
export const famousPlies = (g: FamousGame): Ply[] => parseGame(famousPgn(g)).plies;

/** The moves to guess, as places in the list of plies. */
export const guessesOf = (g: FamousGame, plies: Ply[]): number[] => plies.filter((p) => p.color === g.you && p.moveNumber >= g.from && p.moveNumber <= g.to).map((p) => p.index);

export const plyLabel = (p: Ply): string => `${p.moveNumber}${p.color === 'w' ? '.' : '...'}${p.san}`;
export const noteOn = (g: FamousGame, p: Ply): string | undefined => g.notes[plyLabel(p).replace(/[+#]$/, '')] ?? g.notes[plyLabel(p)];

export type Verdict = 'same' | 'better' | 'equal' | 'good' | 'miss';
/** The build writes a mate in n as 10000 - n. */
const MATE_CP = 9000;

/** How good a guess is, next to the move of the game. */
export function judgeGuess(row: string, played: string, guess: string): Verdict {
  if (guess === played) return 'same';
  const words = row.split(' ');
  const cp = (uci: string) => {
    const at = words.indexOf(uci);
    return at < 0 ? null : Number(words[at + 1]);
  };
  const [mine, theirs] = [cp(guess), cp(played)];
  if (mine === null || theirs === null) return 'miss';
  const level = (n: number) => (n > MATE_CP ? n : Math.min(n, GUESS.wonCp));
  const win = (n: number) => winPercent(n > MATE_CP ? { type: 'mate', value: 1 } : { type: 'cp', value: n });
  const [more, gain] = [level(mine) - level(theirs), win(mine) - win(theirs)];
  if (more >= GUESS.betterCp && gain >= GUESS.betterWin) return 'better';
  if (more >= -GUESS.equalCp) return 'equal';
  return gain >= -GUESS.goodWin ? 'good' : 'miss';
}

/** A game being played through. An empty guess is one that was given up. */
export interface GuessRun {
  id: string;
  guesses: string[];
}

export function readRun(raw: unknown): GuessRun | null {
  const r = raw as Partial<GuessRun> | null;
  const game = famousById(r?.id);
  if (!game || !Array.isArray(r!.guesses) || !r!.guesses.every((x) => typeof x === 'string')) return null;
  const total = guessesOf(game, famousPlies(game)).length;
  return r!.guesses.length <= total ? { id: game.id, guesses: r!.guesses } : null;
}

export function verdictsOf(rows: string[], plies: Ply[], at: number[], guesses: string[]): Verdict[] {
  return guesses.map((g, i) => (g ? judgeGuess(rows[i] ?? '', plies[at[i]].uci, g) : 'miss'));
}
export const pointsOf = (verdicts: Verdict[]): number => verdicts.reduce((sum, v) => sum + GUESS.points[v], 0);
export const percentOf = (verdicts: Verdict[], total: number): number => Math.round((pointsOf(verdicts) / (total * GUESS.points.same)) * 100);
export const gradeOf = (percent: number): string => GUESS_GRADES.find(([from]) => percent >= from)![1];

/** The best score per game, in percent. */
export function readBest(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(Object.entries(raw).filter(([id, n]) => famousById(id) && Number.isInteger(n) && n >= 0 && n <= 100)) as Record<string, number>;
}
