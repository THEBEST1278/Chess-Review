import { useState } from 'preact/hooks';
import { ENDGAMES } from '../../config/endgames';
import { OPENINGS } from '../../config/openings';
import { PUZZLE_THEMES, START_RATINGS } from '../../config/puzzles';
import type { EngineFlavor } from '../../engine/pool';
import { allLines, isDue, linesOf, ownDrill, readOwnLine, whenDue, type DrillLine } from '../../lib/drill';
import { newProgress } from '../../lib/puzzles';
import { load, save } from '../../lib/storage';
import type { Color } from '../../lib/types';
import { CARDS_KEY, loadCards, loadEndgames, loadOwnLines, OWN_LINES_KEY, PROGRESS_KEY, savedProgress, loadRush } from './progress';
import { FamousHub } from './FamousHub';
import { MistakeHub } from './MistakeHub';
import type { TrainSession } from './Train';

type Mode = 'puzzles' | 'mistakes' | 'famous' | 'openings' | 'endgames';
const MODES: [Mode, string][] = [
  ['puzzles', 'Puzzles'],
  ['mistakes', 'My games'],
  ['famous', 'Famous games'],
  ['openings', 'Openings'],
  ['endgames', 'Endgames'],
];

type Start = (s: TrainSession) => void;

export function TrainHub({ flavor, onStart }: { flavor: EngineFlavor; onStart: Start }) {
  const [mode, setMode] = useState<Mode>(() => {
    const m = load<Mode>('trainMode', 'puzzles');
    return MODES.some(([id]) => id === m) ? m : 'puzzles';
  });
  return (
    <>
      <div class="seg seg-lg play-modes train-modes" role="radiogroup" aria-label="What to practice">
        {MODES.map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            class={mode === m ? 'on' : ''}
            onClick={() => {
              setMode(m);
              save('trainMode', m);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'puzzles' ? <PuzzleHub onStart={onStart} /> : mode === 'mistakes' ? <MistakeHub flavor={flavor} onStart={onStart} /> : mode === 'famous' ? <FamousHub onStart={onStart} /> : mode === 'openings' ? <OpeningHub onStart={onStart} /> : <EndgameHub onStart={onStart} />}
    </>
  );
}

function PuzzleHub({ onStart }: { onStart: Start }) {
  const [progress, setProgress] = useState(savedProgress);
  const [rush] = useState(loadRush);
  const start = (theme: string) => onStart({ kind: 'puzzles', theme });

  if (!progress) {
    return (
      <div class="play-setup">
        <div class="setup-row">
          <span class="setup-label">How good are you at chess?</span>
          <div class="chips train-chips">
            {START_RATINGS.map(([rating, label]) => (
              <button
                key={rating}
                type="button"
                class="chip"
                onClick={() => {
                  const p = newProgress(rating);
                  save(PROGRESS_KEY, p);
                  setProgress(p);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <span class="muted">Just a starting point. The puzzles adapt as you solve them.</span>
        </div>
      </div>
    );
  }
  return (
    <div class="play-setup">
      <div class="train-stats">
        <span>
          <strong>{progress.rating}</strong> rating
        </span>
        <span>
          <strong>{progress.solved}</strong> solved
        </span>
        <span>
          <strong>{progress.best}</strong> best streak
        </span>
      </div>
      <button class="btn btn-primary btn-lg" onClick={() => start('mixed')}>
        Solve puzzles
      </button>
      <button class="btn btn-lg" onClick={() => onStart({ kind: 'rush' })}>
        Puzzle rush{rush.best > 0 && ` · best ${rush.best}`}
      </button>
      {progress.missed.length > 0 && (
        <button class="btn" onClick={() => start('missed')}>
          Retry missed ({progress.missed.length})
        </button>
      )}
      <div class="setup-row">
        <span class="setup-label">Or practice one theme</span>
        <div class="chips train-chips">
          {PUZZLE_THEMES.map(([id, label]) => (
            <button key={id} type="button" class="chip" onClick={() => start(id)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The openings that were unfolded, so they still are after a practice. */
const unfolded = new Set<string>();

function OpeningHub({ onStart }: { onStart: Start }) {
  const [own, setOwn] = useState(loadOwnLines);
  const [cards] = useState(loadCards);
  const now = Date.now();
  const due = allLines(own).filter((l) => isDue(cards[l.key], now));
  const drill = (lines: DrillLine[]) => onStart({ kind: 'drill', keys: lines.map((l) => l.key) });

  const status = (l: DrillLine) => {
    const card = cards[l.key];
    return !card ? 'New' : card.due <= now ? 'Practice now' : `Known · again ${whenDue(card.due, now)}`;
  };
  const remove = (id: string) => {
    const rest = own.filter((l) => l.id !== id);
    save(OWN_LINES_KEY, rest);
    const { [`own/${id}`]: _, ...left } = loadCards();
    save(CARDS_KEY, left);
    setOwn(rest);
  };
  const row = (l: DrillLine, onRemove?: () => void) => (
    <li key={l.key}>
      <button type="button" class="train-line" onClick={() => drill([l])}>
        <span>{l.name}</span>
        <span class={`muted ${isDue(cards[l.key], now) ? 'train-due' : ''}`}>{status(l)}</span>
      </button>
      {onRemove && (
        <button type="button" class="btn btn-ghost btn-sm" aria-label={`Delete ${l.name}`} onClick={onRemove}>
          Delete
        </button>
      )}
    </li>
  );
  const course = (color: Color) =>
    OPENINGS.filter((c) => c.color === color).map((c) => {
      const lines = linesOf(c);
      const known = lines.filter((l) => cards[l.key]?.level).length;
      // New ones first, then those that are due; everything if all is known.
      const todo = [...lines.filter((l) => !cards[l.key]), ...lines.filter((l) => isDue(cards[l.key], now))];
      return (
        <details key={c.id} class="card train-course" open={unfolded.has(c.id)} onToggle={(e) => ((e.target as HTMLDetailsElement).open ? unfolded.add(c.id) : unfolded.delete(c.id))}>
          <summary>
            <span class={`piece-dot piece-dot-${c.color}`} aria-hidden="true" />
            <strong>{c.name}</strong>
            <span class="muted">
              {known}/{lines.length}
            </span>
          </summary>
          <p class="muted">{c.idea}</p>
          <ul>{lines.map((l) => row(l))}</ul>
          <button class="btn btn-primary" onClick={() => drill(todo.length ? todo : lines)}>
            {!known && todo.length === lines.length ? 'Learn it' : todo.length ? 'Continue' : 'Run through it again'}
          </button>
        </details>
      );
    });

  return (
    <div class="train-list">
      {due.length > 0 && (
        <div class="resume">
          <span>
            <strong>{due.length}</strong> line{due.length === 1 ? '' : 's'} to review today
          </span>
          <button class="btn btn-primary" onClick={() => drill(due)}>
            Review
          </button>
        </div>
      )}
      <p class="muted">Learn a line with arrows, then play it from memory. Lines you know come back after 1 day, 3 days, a week and so on.</p>
      <h3>With White</h3>
      {course('w')}
      <h3>With Black</h3>
      {course('b')}
      <h3>My lines</h3>
      {own.length > 0 && (
        <div class="card train-course">
          <ul>{own.map((l) => row(ownDrill(l), () => remove(l.id)))}</ul>
        </div>
      )}
      <AddLine
        onAdd={(name, color, text) => {
          const lines = [...own, readOwnLine(name, color, text, Date.now().toString(36))];
          save(OWN_LINES_KEY, lines);
          setOwn(lines);
        }}
      />
    </div>
  );
}

function AddLine({ onAdd }: { onAdd: (name: string, color: Color, text: string) => void }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState<Color>('w');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <details class="card train-course">
      <summary>
        <strong>Add your own line</strong>
      </summary>
      <form
        class="train-form"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            onAdd(name, color, text);
            setName('');
            setText('');
            setError(null);
          } catch (err) {
            setError((err as Error).message);
          }
        }}
      >
        <input value={name} maxLength={60} placeholder="Name" aria-label="Name of the line" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
        <div class="seg" role="radiogroup" aria-label="Your side">
          {(['w', 'b'] as const).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={color === c} class={color === c ? 'on' : ''} onClick={() => setColor(c)}>
              {c === 'w' ? 'White' : 'Black'}
            </button>
          ))}
        </div>
        <textarea value={text} rows={3} spellcheck={false} placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5" aria-label="Moves" onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
        {error && <p class="error">{error}</p>}
        <button class="btn btn-primary" type="submit" disabled={!text.trim()}>
          Add line
        </button>
      </form>
    </details>
  );
}

function EndgameHub({ onStart }: { onStart: Start }) {
  const [done] = useState(loadEndgames);
  return (
    <div class="train-list">
      <p class="muted">Play them out against full-strength Stockfish. It tells you when a move lets the goal slip.</p>
      {[...new Set(ENDGAMES.map((e) => e.group))].map((group) => (
        <div key={group}>
          <h3>{group}</h3>
          <div class="card train-course">
            <ul>
              {ENDGAMES.filter((e) => e.group === group).map((e) => (
                <li key={e.id}>
                  <button type="button" class="train-line" onClick={() => onStart({ kind: 'endgame', id: e.id })}>
                    <span>{e.name}</span>
                    <span class={`muted ${done.includes(e.id) ? 'train-done' : ''}`}>{done.includes(e.id) ? '✓ Done' : e.goal === 'win' ? 'Win' : 'Draw'}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </div>
  );
}
