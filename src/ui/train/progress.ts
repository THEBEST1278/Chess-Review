import { START_RATINGS } from '../../config/puzzles';
import { readCards, readOwnLines, type Cards, type OwnLine } from '../../lib/drill';
import { newProgress, readProgress, type PuzzleProgress } from '../../lib/puzzles';
import { mergeGame, readMistakes, type Mistake } from '../../lib/mistakes';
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
const CHECKED_KEY = 'checkedGames';
const CHECKED_LIMIT = 1000;

export const loadMistakes = (): Mistake[] => readMistakes(load(MISTAKES_KEY, null));
export const saveMistakes = (game: string, found: Mistake[]) => save(MISTAKES_KEY, mergeGame(loadMistakes(), game, found));
export const updateMistake = (id: string, change: Partial<Mistake>) => save(MISTAKES_KEY, loadMistakes().map((m) => (m.id === id ? { ...m, ...change } : m)));
export const forgetPlayer = (player: string) => save(MISTAKES_KEY, loadMistakes().filter((m) => m.player !== player));

/** Games already searched for mistakes. */
export function loadChecked(): string[] {
  const ids = load<unknown>(CHECKED_KEY, []);
  return Array.isArray(ids) ? ids.filter((x) => typeof x === 'string') : [];
}
export function markChecked(id: string): void {
  const ids = loadChecked();
  if (!ids.includes(id)) save(CHECKED_KEY, [...ids, id].slice(-CHECKED_LIMIT));
}
