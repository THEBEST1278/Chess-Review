import { START_RATINGS } from '../../config/puzzles';
import { readCards, readOwnLines, type Cards, type OwnLine } from '../../lib/drill';
import { newProgress, readProgress, type PuzzleProgress } from '../../lib/puzzles';
import { mergeGame, readMistakes, type Mistake } from '../../lib/mistakes';
import { readRush, type RushRecord } from '../../lib/rush';
import { addStat, readStats, type GameStat } from '../../lib/stats';
import { readBest, readRun, type GuessRun } from '../../lib/guess';
import { load, save } from '../../lib/storage';

/** Training progress, kept in this browser only. */
export const PROGRESS_KEY = 'puzzles';
export const CARDS_KEY = 'drillCards';
export const OWN_LINES_KEY = 'ownLines';
export const ENDGAMES_KEY = 'endgamesDone';

export const savedProgress = (): PuzzleProgress | null => readProgress(load(PROGRESS_KEY, null));
export const loadProgress = (): PuzzleProgress => savedProgress() ?? newProgress(START_RATINGS[1][0]);
export const loadCards = (): Cards => readCards(load(CARDS_KEY, null));
export const loadOwnLines = (): OwnLine[] => readOwnLines(load(OWN_LINES_KEY, null));
export function loadEndgames(): string[] {
  const done = load<unknown>(ENDGAMES_KEY, []);
  return Array.isArray(done) ? done.filter((x) => typeof x === 'string') : [];
}

const MISTAKES_KEY = 'mistakes';
const CHECKED_KEY = 'gamesLookedAt';
const CHECKED_LIMIT = 1000;

export const loadMistakes = (): Mistake[] => readMistakes(load(MISTAKES_KEY, null));
export const saveMistakes = (game: string, found: Mistake[]) => save(MISTAKES_KEY, mergeGame(loadMistakes(), game, found));
export const updateMistake = (id: string, change: Partial<Mistake>) => save(MISTAKES_KEY, loadMistakes().map((m) => (m.id === id ? { ...m, ...change } : m)));
export const forgetPlayer = (player: string) => save(MISTAKES_KEY, loadMistakes().filter((m) => m.player !== player));

/** Games that already gave their mistakes and stats. */
export function loadChecked(): string[] {
  const ids = load<unknown>(CHECKED_KEY, []);
  return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [];
}
export function markChecked(id: string): void {
  const ids = loadChecked();
  if (!ids.includes(id)) save(CHECKED_KEY, [...ids, id].slice(-CHECKED_LIMIT));
}

const RUSH_KEY = 'puzzleRush';
export const loadRush = (): RushRecord => readRush(load(RUSH_KEY, null));
/** Rush doesn't touch your puzzle rating, but what you missed joins the ones to retry. */
export function saveRush(score: number, missed: string[]): void {
  const { best, runs } = loadRush();
  save(RUSH_KEY, { best: Math.max(best, score), runs: runs + 1 });
  const progress = loadProgress();
  if (missed.length) save(PROGRESS_KEY, { ...progress, missed: [...new Set([...progress.missed, ...missed])] });
}

const STATS_KEY = 'gameStats';
export const loadStats = (): GameStat[] => readStats(load(STATS_KEY, null));
export const saveStat = (stat: GameStat) => save(STATS_KEY, addStat(loadStats(), stat));
export const forgetStats = (player: string) => save(STATS_KEY, loadStats().filter((s) => s.player !== player));

const GUESS_RUN_KEY = 'guessRun';
const GUESS_BEST_KEY = 'guessBest';
/** The famous game you are in the middle of. */
export const loadGuessRun = (): GuessRun | null => readRun(load(GUESS_RUN_KEY, null));
export const saveGuessRun = (run: GuessRun | null) => save(GUESS_RUN_KEY, run);
export const loadGuessBest = (): Record<string, number> => readBest(load(GUESS_BEST_KEY, null));
/** Returns the best score there was before. */
export function saveGuessBest(id: string, percent: number): number | undefined {
  const all = loadGuessBest();
  if (percent > (all[id] ?? -1)) save(GUESS_BEST_KEY, { ...all, [id]: percent });
  return all[id];
}
