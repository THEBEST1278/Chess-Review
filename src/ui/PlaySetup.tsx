import { useState } from 'preact/hooks';
import { personaById, PERSONAS, REMATCHES, type Persona } from '../config/personas';
import { BOT_LEVELS, botLevel } from '../config/play';
import { beatenOf, isBeaten, isOpen, keyTo, nextRival, rematchesOpen } from '../lib/ladder';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { CLOCK_KEY, ClockPick, loadMinutes } from './clock';
import { LadderPath } from './LadderPath';
import { loadTrophies, type SavedGame } from './Play';

export type ColorChoice = Color | 'random';
export const pickColor = (c: ColorChoice): Color => (c === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : c);

interface Props {
  saved: SavedGame | null;
  /** Starting is not possible right now. */
  disabled?: boolean;
  /** Offer the opponents with a personality too. */
  characters?: boolean;
  onStart: (color: Color, level: number, persona?: string, minutes?: number) => void;
  onResume: () => void;
}

export function PlaySetup({ saved, disabled, characters, onStart, onResume }: Props) {
  const [color, setColor] = useState<ColorChoice>(() => load<ColorChoice>('playColor', 'w'));
  const [level, setLevel] = useState<number>(() => load('playLevel', 3));
  const info = botLevel(level);
  const [minutes, setMinutes] = useState(loadMinutes);
  const [byLevel, setByLevel] = useState(() => load('playByLevel', false));
  const [trophies] = useState(loadTrophies);
  const [anyone, setAnyone] = useState(() => load('playAnyone', false));
  const open = (p: Persona, free = anyone) => free || isOpen(trophies, p);
  const [persona, setPersona] = useState(() => {
    const last = personaById(load('playPersona', ''));
    // On the road, on to whoever is next.
    return last && (anyone || (open(last) && !isBeaten(trophies, last))) ? last : nextRival(trophies);
  });
  const again = !!persona.of;
  const people = again ? REMATCHES : PERSONAS;
  const withPersona = characters && !byLevel;
  const beaten = beatenOf(trophies, people);
  const locked = withPersona && !open(persona);
  const savedPersona = personaById(saved?.persona);

  const start = () => {
    save('playColor', color);
    save('playLevel', level);
    save('playPersona', persona.id);
    if (characters) save(CLOCK_KEY, minutes);
    onStart(pickColor(color), level, withPersona ? persona.id : undefined, characters ? minutes : 0);
  };

  return (
    <div class="play-setup">
      {saved && (
        <div class="resume">
          <span>
            Unfinished game vs <strong>{savedPersona?.name ?? `Level ${saved.level}`}</strong> · {Math.ceil(saved.moves.length / 2)} move{Math.ceil(saved.moves.length / 2) > 1 ? 's' : ''}
          </span>
          <button class="btn btn-primary" onClick={onResume}>
            Resume
          </button>
        </div>
      )}

      <div class="setup-row">
        <span class="setup-label">Play as</span>
        <div class="seg seg-lg" role="radiogroup" aria-label="Your color">
          {(
            [
              ['w', 'White'],
              ['random', 'Random'],
              ['b', 'Black'],
            ] as const
          ).map(([value, label]) => (
            <button key={value} role="radio" aria-checked={color === value} class={color === value ? 'on' : ''} onClick={() => setColor(value)}>
              {value !== 'random' && <span class={`piece-dot piece-dot-${value}`} />}
              {label}
            </button>
          ))}
        </div>
      </div>

      {characters && <ClockPick minutes={minutes} onPick={setMinutes} />}

      {characters && (
        <div class="seg" role="radiogroup" aria-label="Kind of opponent">
          {([[false, 'Characters'], [true, 'Levels 1–8']] as const).map(([v, label]) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={byLevel === v}
              class={byLevel === v ? 'on' : ''}
              onClick={() => {
                setByLevel(v);
                save('playByLevel', v);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {withPersona ? (
      <div class="setup-row">
        <span class="setup-label">Opponent · {beaten} of {people.length} beaten</span>
        {(anyone || rematchesOpen(trophies)) && (
          <div class="seg" role="radiogroup" aria-label="Round">
            {([[false, 'First round'], [true, 'Rematches']] as const).map(([v, label]) => (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={again === v}
                class={again === v ? 'on' : ''}
                onClick={() => again !== v && setPersona((v ? REMATCHES : PERSONAS)[people.indexOf(persona)])}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <LadderPath key={again ? 'rematch' : 'first'} round={again ? 'rematch' : 'first'} trophies={trophies} anyone={anyone} selected={persona} onPick={setPersona} onFinish={again ? undefined : () => setPersona(REMATCHES[0])} />
        <div class="persona-info" aria-live="polite">
          <strong>{persona.title}</strong>
          <span>{persona.blurb}</span>
          <span class="muted">How to beat {persona.name}: {persona.tip}</span>
        </div>
        {beaten > 0 && <p class="muted persona-key">✓ beaten · gold ✓ beaten without take-backs or hints</p>}
        <label class="switch">
          <input
            type="checkbox"
            checked={anyone}
            onChange={(e) => {
              const free = (e.target as HTMLInputElement).checked;
              setAnyone(free);
              save('playAnyone', free);
              if (!open(persona, free)) setPersona(nextRival(trophies));
            }}
          />
          <span class="switch-track" aria-hidden="true" />
          Play anyone, in any order
        </label>
      </div>
      ) : (
      <div class="setup-row">
        <span class="setup-label">Difficulty</span>
        <div class="levels" role="radiogroup" aria-label="Difficulty level">
          {BOT_LEVELS.map((l) => (
            <button
              key={l.level}
              role="radio"
              aria-checked={l.level === level}
              aria-label={`Level ${l.level}, ${l.name}`}
              class={`level ${l.level === level ? 'on' : ''}`}
              style={{ '--lvl': String(l.level) } as Record<string, string>}
              onClick={() => setLevel(l.level)}
            >
              {l.level}
            </button>
          ))}
        </div>
        <p class="level-info">
          <strong>{info.name}</strong> <span class="muted">· {info.blurb}</span>
        </p>
      </div>
      )}

      <button class="btn btn-primary btn-lg" disabled={disabled || locked} onClick={start}>
        {locked ? `Beat ${keyTo(persona)?.name} first` : withPersona ? `Play ${persona.name}` : saved ? 'Start a new game' : 'Start game'}
      </button>
    </div>
  );
}
