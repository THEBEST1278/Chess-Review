import { useRef, useState } from 'preact/hooks';
import { playableWithFriend, VARIANTS, variantById } from '../config/variants';
import { newClock } from '../lib/clock';
import { CUSTOM_ID, type CustomSetup } from '../lib/custom';
import type { SiteGame } from '../lib/games';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import type { FriendGame } from './Friend';
import type { SavedGame } from './Play';
import { FriendSetup } from './FriendSetup';
import { OnlineLobby } from './OnlineLobby';
import { OpponentSetup } from './OpponentSetup';
import { Playground } from './Playground';
import { PlaySetup } from './PlaySetup';

export type PlayMode = 'stockfish' | 'friend' | 'online' | 'variants';

const MODES: [PlayMode, string][] = [
  ['stockfish', 'Stockfish'],
  ['friend', 'A friend'],
  ['online', 'Online'],
  ['variants', 'Variants'],
];

export interface PlayHubProps {
  mode: PlayMode;
  onMode: (m: PlayMode) => void;
  savedGame: SavedGame | null;
  onPlay: (color: Color, level: number, persona?: string, minutes?: number) => void;
  onResume: () => void;
  savedFriendGame: FriendGame | null;
  onPlayFriend: (white: string, black: string, autoFlip: boolean, rules?: Pick<FriendGame, 'variant' | 'custom' | 'clock'>) => void;
  onResumeFriend: () => void;
  savedVariantGame: SavedGame | null;
  onPlayVariant: (variant: string, color: Color, level: number) => void;
  onResumeVariant: () => void;
  onPlayCustom: (setup: CustomSetup, color: Color, level: number) => void;
  savedVariantFriendGame: FriendGame | null;
  onResumeVariantFriend: () => void;
  onOpenOnline: (id: string) => void;
  /** Look back at a game played on Lichess. */
  onReviewOnline: (g: SiteGame, username: string) => void;
}

/** Pick a variant (when there is more than one), read its rules, and play it. */
function Variants(props: PlayHubProps) {
  const { savedVariantGame: saved, onPlayVariant, onResumeVariant } = props;
  const [id, setId] = useState(() => load('variantPick', saved?.variant ?? VARIANTS[0].id));
  const pick = (v: string) => {
    setId(v);
    save('variantPick', v);
  };
  const playground = useRef<HTMLDivElement>(null);
  const custom = id === CUSTOM_ID;
  const variant = variantById(id) ?? VARIANTS[0];
  const savedFriend = props.savedVariantFriendGame;
  const bot = {
    saved: saved?.variant === variant.id ? saved : null,
    onStart: (color: Color, level: number) => onPlayVariant(variant.id, color, level),
    onResume: onResumeVariant,
  };
  return (
    <>
      <div class="variant-list" role="radiogroup" aria-label="Variant">
        {VARIANTS.map((v) => (
          <button key={v.id} type="button" role="radio" aria-checked={!custom && v === variant} class={`variant-card ${!custom && v === variant ? 'on' : ''}`} onClick={() => pick(v.id)}>
            <img src={`pieces/${v.icon}.svg`} alt="" width="46" height="46" />
            <span>
              <strong>{v.name}</strong>
              <span class="muted">{v.tagline}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          class={`variant-card ${custom ? 'on' : ''}`}
          onClick={() => {
            pick(CUSTOM_ID);
            // It opens below the list, which may be off the screen.
            setTimeout(() => playground.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
          }}
        >
          <img src="pieces/custom/icon.svg" alt="" width="46" height="46" />
          <span>
            <strong>Custom</strong>
            <span class="muted">Your own board, pieces and mix of rules.</span>
          </span>
        </button>
      </div>
      {custom ? (
        <div ref={playground}>
          <Playground {...props} />
        </div>
      ) : (
        <>
          <ul class="variant-rules">
            {variant.howTo.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {playableWithFriend(variant) ? (
            <OpponentSetup
              {...bot}
              savedFriend={savedFriend?.variant === variant.id ? savedFriend : null}
              onStartFriend={(white, black, autoFlip) => props.onPlayFriend(white, black, autoFlip, { variant: variant.id })}
              onResumeFriend={props.onResumeVariantFriend}
            />
          ) : (
            <PlaySetup {...bot} />
          )}
        </>
      )}
    </>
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
      {props.mode === 'stockfish' && <PlaySetup characters saved={props.savedGame} onStart={props.onPlay} onResume={props.onResume} />}
      {props.mode === 'friend' && <FriendSetup timed saved={props.savedFriendGame} onStart={(white, black, autoFlip, minutes) => props.onPlayFriend(white, black, autoFlip, { clock: newClock(minutes) })} onResume={props.onResumeFriend} />}
      {props.mode === 'online' && <OnlineLobby onOpen={props.onOpenOnline} onReview={props.onReviewOnline} />}
      {props.mode === 'variants' && <Variants {...props} />}
    </>
  );
}
