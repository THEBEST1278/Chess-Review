/** The history of games played here. A game moves into it from its save slot, when it is over or about to be replaced. */
import { addPast, readPast, worthKeeping, type PastGame } from '../lib/history';
import { load, save } from '../lib/storage';
import { FRIEND_GAME_KEY, friendResult, type FriendGame } from './Friend';
import { playResult, SAVED_GAME_KEY, type SavedGame } from './Play';
import { viewGame } from './variantView';

const HISTORY_KEY = 'plyGames';

function fromPlay(g: SavedGame): PastGame {
  const view = viewGame(g.moves, undefined);
  return {
    id: `p${g.startedAt}`,
    at: g.startedAt,
    moves: g.moves.join(' '),
    result: playResult(g, view),
    minutes: g.clock?.minutes,
    bot: { color: g.color, level: g.level, persona: g.persona, tookBack: g.tookBack || undefined, hinted: g.hinted || undefined },
  };
}

function fromFriend(g: FriendGame): PastGame {
  const view = viewGame(g.moves, undefined);
  return { id: `f${g.startedAt}`, at: g.startedAt, moves: g.moves.join(' '), result: friendResult(view.result, g.ended, view.fen), minutes: g.clock?.minutes, names: { w: g.white, b: g.black } };
}

function keep<T extends { startedAt: number }>(key: string, read: (g: T) => PastGame, when: (g: PastGame) => boolean): void {
  try {
    const g = load<T | null>(key, null);
    if (!g) return;
    const past = read(g);
    if (!worthKeeping(past) || !when(past) || !readPast([past]).length) return;
    save(HISTORY_KEY, addPast(readPast(load(HISTORY_KEY, null)), past));
  } catch {
    /* a broken save: nothing to keep */
  }
}

/** Before another game takes the slot. (Going on with the same game changes nothing.) */
export const keepBeforePlay = (next: SavedGame) => keep<SavedGame>(SAVED_GAME_KEY, fromPlay, (g) => g.at !== next.startedAt);
export const keepBeforeFriend = (next: FriendGame) => keep<FriendGame>(FRIEND_GAME_KEY, fromFriend, (g) => g.at !== next.startedAt);

/** Newest first, with games that just ended. */
export function loadPast(): PastGame[] {
  keep<SavedGame>(SAVED_GAME_KEY, fromPlay, (g) => !!g.result);
  keep<FriendGame>(FRIEND_GAME_KEY, fromFriend, (g) => !!g.result);
  return readPast(load(HISTORY_KEY, null));
}
