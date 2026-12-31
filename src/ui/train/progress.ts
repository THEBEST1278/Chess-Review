import { START_RATINGS } from '../../config/puzzles';
import { readCards, readOwnLines, type Cards, type OwnLine } from '../../lib/drill';
import { newProgress, readProgress, type PuzzleProgress } from '../../lib/puzzles';
import { load } from '../../lib/storage';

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
