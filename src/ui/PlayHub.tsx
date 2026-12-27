import { useState } from 'preact/hooks';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import type { FriendGame } from './Friend';
import type { SavedGame } from './Play';
import { PlaySetup } from './PlaySetup';

export type PlayMode = 'stockfish' | 'friend' | 'variants';

const MODES: [PlayMode, string][] = [
  ['stockfish', 'Stockfish'],
  ['friend', 'A friend'],
  ['variants', 'Variants'],
];

export interface PlayHubProps {
  mode: PlayMode;
  onMode: (m: PlayMode) => void;
  savedGame: SavedGame | null;
  onPlay: (color: Color, level: number) => void;
  onResume: () => void;
  savedFriendGame: FriendGame | null;
  onPlayFriend: (white: string, black: string, autoFlip: boolean) => void;
  onResumeFriend: () => void;
}

function FriendSetup({ savedFriendGame: saved, onPlayFriend, onResumeFriend }: PlayHubProps) {
  const [names, setNames] = useState(() => load('friendNames', { w: '', b: '' }));
  const [autoFlip, setAutoFlip] = useState(() => load('friendAutoFlip', true));

  const start = (e: Event) => {
    e.preventDefault();
    save('friendNames', names);
    save('friendAutoFlip', autoFlip);
    onPlayFriend(names.w.trim() || 'White', names.b.trim() || 'Black', autoFlip);
  };
  const field = (c: Color, label: string) => (
    <label class="friend-name">
      <span class={`piece-dot piece-dot-${c}`} />
      <input
        value={names[c]}
        maxLength={24}
        placeholder={label}
        aria-label={`${label} player's name`}
        autocomplete="off"
        onInput={(e) => setNames({ ...names, [c]: (e.target as HTMLInputElement).value })}
      />
    </label>
  );

  return (
    <form class="play-setup" onSubmit={start}>
      {saved && (
        <div class="resume">
          <span>
            Unfinished game: <strong>{saved.white}</strong> vs <strong>{saved.black}</strong>
          </span>
          <button type="button" class="btn btn-primary" onClick={onResumeFriend}>
            Resume
          </button>
        </div>
      )}
      <p class="muted setup-blurb">Two players, one device. Take turns moving on the same board.</p>
      <div class="setup-row">
        <span class="setup-label">Players (names optional)</span>
        <div class="friend-names">
          {field('w', 'White')}
          <button type="button" class="btn btn-sm" onClick={() => setNames({ w: names.b, b: names.w })} title="Swap colors" aria-label="Swap colors">
            ⇄
          </button>
          {field('b', 'Black')}
        </div>
      </div>
      <label class="switch">
        <input type="checkbox" checked={autoFlip} onChange={(e) => setAutoFlip((e.target as HTMLInputElement).checked)} />
        <span class="switch-track" aria-hidden="true" />
        Turn the board after each move
      </label>
      <button class="btn btn-primary btn-lg" type="submit">
        {saved ? 'Start a new game' : 'Start game'}
      </button>
    </form>
  );
}

/** Reserved space: variants to play against Stockfish go here once they are chosen. */
function Variants() {
  return (
    <div class="play-setup variants-empty">
      <span class="setup-label">Coming soon</span>
      <h2>Chess variants vs Stockfish</h2>
      <p class="muted setup-blurb">New ways to play against Stockfish will show up here.</p>
    </div>
  );
}

export function PlayHub(props: PlayHubProps) {
  return (
    <>
      <div class="seg seg-lg play-modes" role="radiogroup" aria-label="What to play">
        {MODES.map(([m, label]) => (
          <button key={m} type="button" role="radio" aria-checked={props.mode === m} class={props.mode === m ? 'on' : ''} onClick={() => props.onMode(m)}>
            {label}
          </button>
        ))}
      </div>
      {props.mode === 'stockfish' && <PlaySetup saved={props.savedGame} onStart={props.onPlay} onResume={props.onResume} />}
      {props.mode === 'friend' && <FriendSetup {...props} />}
      {props.mode === 'variants' && <Variants />}
    </>
  );
}
