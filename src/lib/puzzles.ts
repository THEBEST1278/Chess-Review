import { lineMove } from './explore';
import type { Color } from './types';

/** A tactics puzzle from the Lichess puzzle database (CC0). */
export interface Puzzle {
  id: string;
  /** Before the opponent's move that sets it up. */
  fen: string;
  /** The opponent's move, your answer, their reply, and so on; the last one is yours. */
  moves: string[];
  rating: number;
  themes: string[];
}

/** data/puzzles/puzzles.json: one string per puzzle, "id|fen|moves|rating|theme numbers". */
export interface PuzzleData {
  themes: string[];
  puzzles: string[];
}

export function readPuzzles({ themes, puzzles }: PuzzleData): Puzzle[] {
  return puzzles.map((row) => {
    const [id, fen, moves, rating, tags] = row.split('|');
    return { id, fen, moves: moves.split(' '), rating: Number(rating), themes: tags ? tags.split(',').map((t) => themes[Number(t)]) : [] };
  });
}

let loaded: Promise<Puzzle[]> | null = null;
export function loadPuzzles(): Promise<Puzzle[]> {
  loaded ??= import('../../data/puzzles/puzzles.json').then((m) => readPuzzles((m.default ?? m) as PuzzleData));
  loaded.catch(() => (loaded = null)); // so it can be tried again
  return loaded;
}

export const solverOf = (p: Puzzle): Color => (p.fen.split(' ')[1] === 'w' ? 'b' : 'w');

/** Judge your move when `done` moves of the puzzle are on the board. Any checkmate counts, as on Lichess. */
export function judge(p: Puzzle, done: number, fen: string, uci: string): 'wrong' | 'right' | 'solved' {
  if (uci === p.moves[done]) return done === p.moves.length - 1 ? 'solved' : 'right';
  return lineMove(fen, uci)?.san.endsWith('#') ? 'solved' : 'wrong';
}

export interface PuzzleProgress {
  rating: number;
  /** Rated puzzles played. */
  played: number;
  solved: number;
  streak: number;
  best: number;
  /** Latest puzzles, so they don't come back too soon. */
  seen: string[];
  /** Puzzles to try again. */
  missed: string[];
}

const SEEN_LIMIT = 5000;
const MISSED_LIMIT = 200;

export const newProgress = (rating: number): PuzzleProgress => ({ rating, played: 0, solved: 0, streak: 0, best: 0, seen: [], missed: [] });

/** Saved progress, or null if there is none (or it is broken). */
export function readProgress(raw: unknown): PuzzleProgress | null {
  const r = raw as PuzzleProgress | null;
  if (!r || typeof r !== 'object' || ![r.rating, r.played, r.solved, r.streak, r.best].every(Number.isFinite)) return null;
  const ids = (list: unknown) => (Array.isArray(list) ? list.filter((x) => typeof x === 'string') : []);
  return { ...r, seen: ids(r.seen), missed: ids(r.missed) };
}

/** Elo against the puzzle, moving faster at first. */
export function newRating(you: number, puzzle: number, won: boolean, played: number): number {
  const expected = 1 / (1 + 10 ** ((puzzle - you) / 400));
  const k = played < 20 ? 40 : 20;
  return Math.max(400, Math.min(3200, Math.round(you + k * ((won ? 1 : 0) - expected))));
}

export function record(p: PuzzleProgress, puzzle: Puzzle, won: boolean): PuzzleProgress {
  const streak = won ? p.streak + 1 : 0;
  return {
    rating: newRating(p.rating, puzzle.rating, won, p.played),
    played: p.played + 1,
    solved: p.solved + (won ? 1 : 0),
    streak,
    best: Math.max(p.best, streak),
    seen: [...p.seen, puzzle.id].slice(-SEEN_LIMIT),
    missed: won ? p.missed.filter((id) => id !== puzzle.id) : [...p.missed.filter((id) => id !== puzzle.id), puzzle.id].slice(-MISSED_LIMIT),
  };
}

const CHOICE = 25;
/** An unseen puzzle close to your rating. Once a theme is used up, its puzzles come round again. */
export function pickPuzzle(all: Puzzle[], theme: string | null, progress: PuzzleProgress, rng: () => number): Puzzle | null {
  const fitting = theme ? all.filter((p) => p.themes.includes(theme)) : all;
  const seen = new Set(progress.seen);
  const fresh = fitting.filter((p) => !seen.has(p.id));
  const last = progress.seen[progress.seen.length - 1];
  const pool = fresh.length ? fresh : fitting.filter((p) => p.id !== last || fitting.length === 1);
  const near = [...pool].sort((a, b) => Math.abs(a.rating - progress.rating) - Math.abs(b.rating - progress.rating)).slice(0, CHOICE);
  return near[Math.floor(rng() * near.length)] ?? null;
}
