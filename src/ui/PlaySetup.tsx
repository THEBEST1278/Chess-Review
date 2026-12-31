import { useState } from 'preact/hooks';
import { personaById, PERSONAS } from '../config/personas';
import { BOT_LEVELS, botLevel } from '../config/play';
import type { Trophies } from '../lib/persona';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { PersonaFace } from './PersonaFace';
import { TROPHIES_KEY, type SavedGame } from './Play';

export type ColorChoice = Color | 'random';

interface Props {
  saved: SavedGame | null;
  /** Starting is not possible right now. */
  disabled?: boolean;
  /** Offer the opponents with a personality too. */
  characters?: boolean;
  onStart: (color: Color, level: number, persona?: string) => void;
  onResume: () => void;
}

const Stars = ({ n }: { n: number }) => (
  <span class="persona-stars" aria-hidden="true">
    {'★'.repeat(n)}
    <i>{'★'.repeat(5 - n)}</i>
  </span>
);

export function PlaySetup({ saved, disabled, characters, onStart, onResume }: Props) {
  const [color, setColor] = useState<ColorChoice>(() => load<ColorChoice>('playColor', 'w'));
  const [level, setLevel] = useState<number>(() => load('playLevel', 3));
  const info = botLevel(level);
  const [byLevel, setByLevel] = useState(() => load('playByLevel', false));
  const [persona, setPersona] = useState(() => personaById(load('playPersona', '')) ?? PERSONAS[0]);
  const [trophies] = useState(() => load<Trophies>(TROPHIES_KEY, {}));
  const withPersona = characters && !byLevel;
  const beaten = PERSONAS.filter((p) => trophies[p.id]?.wins).length;
  const savedPersona = personaById(saved?.persona);

  const start = () => {
    save('playColor', color);
    save('playLevel', level);
    save('playPersona', persona.id);
    onStart(color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color, level, withPersona ? persona.id : undefined);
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
        <span class="setup-label">Opponent · {beaten} of {PERSONAS.length} beaten</span>
        <div class="personas" role="radiogroup" aria-label="Opponent">
          {PERSONAS.map((p) => {
            const won = trophies[p.id];
            const mark = won?.wins ? (won.clean ? 'beaten without take-backs' : 'beaten') : '';
            return (
              <button key={p.id} type="button" role="radio" aria-checked={p === persona} aria-label={`${p.name}, ${p.title}, difficulty ${p.stars} of 5${mark && `, ${mark}`}`} class={`persona ${p === persona ? 'on' : ''}`} onClick={() => setPersona(p)}>
                <PersonaFace persona={p} size={52} />
                <strong>{p.name}</strong>
                <Stars n={p.stars} />
                {mark && (
                  <span class={`persona-won ${won.clean ? 'clean' : ''}`} title={mark[0].toUpperCase() + mark.slice(1)}>
                    ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div class="persona-info" aria-live="polite">
          <strong>{persona.title}</strong>
          <span>{persona.blurb}</span>
          <span class="muted">How to beat {persona.name}: {persona.tip}</span>
        </div>
        {beaten > 0 && <p class="muted persona-key">✓ beaten · gold ✓ beaten without take-backs</p>}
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

      <button class="btn btn-primary btn-lg" disabled={disabled} onClick={start}>
        {withPersona ? `Play ${persona.name}` : saved ? 'Start a new game' : 'Start game'}
      </button>
    </div>
  );
}
