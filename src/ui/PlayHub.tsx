import { useRef, useState } from 'preact/hooks';
import { VARIANTS, variantById } from '../config/variants';
import { CUSTOM_ID, type CustomSetup } from '../lib/custom';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import type { FriendGame } from './Friend';
import type { SavedGame } from './Play';
import { FriendSetup } from './FriendSetup';
import { Playground } from './Playground';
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
  onPlayFriend: (white: string, black: string, autoFlip: boolean, custom?: CustomSetup) => void;
  onResumeFriend: () => void;
  savedVariantGame: SavedGame | null;
  onPlayVariant: (variant: string, color: Color, level: number) => void;
  onResumeVariant: () => void;
  onPlayCustom: (setup: CustomSetup, color: Color, level: number) => void;
  savedCustomFriendGame: FriendGame | null;
  onResumeCustomFriend: () => void;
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
          <PlaySetup
            saved={saved?.variant === variant.id ? saved : null}
            onStart={(color, level) => onPlayVariant(variant.id, color, level)}
            onResume={onResumeVariant}
          />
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
      {props.mode === 'stockfish' && <PlaySetup saved={props.savedGame} onStart={props.onPlay} onResume={props.onResume} />}
      {props.mode === 'friend' && <FriendSetup saved={props.savedFriendGame} onStart={props.onPlayFriend} onResume={props.onResumeFriend} />}
      {props.mode === 'variants' && <Variants {...props} />}
    </>
  );
}
