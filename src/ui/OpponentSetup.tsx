import { useState } from 'preact/hooks';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import type { FriendGame } from './Friend';
import { FriendSetup } from './FriendSetup';
import type { SavedGame } from './Play';
import { PlaySetup } from './PlaySetup';

type Opponent = 'stockfish' | 'friend';

interface Props {
  /** Starting is not possible right now. */
  disabled?: boolean;
  saved: SavedGame | null;
  onStart: (color: Color, level: number) => void;
  onResume: () => void;
  savedFriend: FriendGame | null;
  onStartFriend: (white: string, black: string, autoFlip: boolean) => void;
  onResumeFriend: () => void;
}

/** Play a variant against Stockfish, or against a friend on the same device. */
export function OpponentSetup({ disabled, saved, onStart, onResume, savedFriend, onStartFriend, onResumeFriend }: Props) {
  const [against, setAgainst] = useState<Opponent>(() => (load<string>('customAgainst', 'stockfish') === 'friend' ? 'friend' : 'stockfish'));
  const option = (value: Opponent, label: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={against === value}
      class={against === value ? 'on' : ''}
      onClick={() => {
        setAgainst(value);
        save('customAgainst', value);
      }}
    >
      {label}
    </button>
  );
  return (
    <>
      <div class="seg seg-lg play-modes" role="radiogroup" aria-label="Opponent">
        {option('stockfish', 'vs Stockfish')}
        {option('friend', 'vs a friend')}
      </div>
      {against === 'stockfish' ? (
        <PlaySetup saved={saved} disabled={disabled} onStart={onStart} onResume={onResume} />
      ) : (
        <FriendSetup saved={savedFriend} disabled={disabled} onStart={onStartFriend} onResume={onResumeFriend} />
      )}
    </>
  );
}
