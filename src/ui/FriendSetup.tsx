import { useState } from 'preact/hooks';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { CLOCK_KEY, ClockPick, loadMinutes } from './clock';
import type { FriendGame } from './Friend';

interface Props {
  saved: FriendGame | null;
  /** Starting is not possible right now. */
  disabled?: boolean;
  /** Offer a clock. */
  timed?: boolean;
  onStart: (white: string, black: string, autoFlip: boolean, minutes: number) => void;
  onResume: () => void;
}

/** Names and board turning for a game on one device. */
export function FriendSetup({ saved, disabled, timed, onStart, onResume }: Props) {
  const [names, setNames] = useState(() => load('friendNames', { w: '', b: '' }));
  const [autoFlip, setAutoFlip] = useState(() => load('friendAutoFlip', true));

  const [minutes, setMinutes] = useState(loadMinutes);

  const start = (e: Event) => {
    e.preventDefault();
    if (timed) save(CLOCK_KEY, minutes);
    save('friendNames', names);
    save('friendAutoFlip', autoFlip);
    onStart(names.w.trim() || 'White', names.b.trim() || 'Black', autoFlip, timed ? minutes : 0);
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
          <button type="button" class="btn btn-primary" onClick={onResume}>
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
      {timed && <ClockPick minutes={minutes} onPick={setMinutes} />}
      <label class="switch">
        <input type="checkbox" checked={autoFlip} onChange={(e) => setAutoFlip((e.target as HTMLInputElement).checked)} />
        <span class="switch-track" aria-hidden="true" />
        Turn the board after each move
      </label>
      <button class="btn btn-primary btn-lg" type="submit" disabled={disabled}>
        {saved ? 'Start a new game' : 'Start game'}
      </button>
    </form>
  );
}
