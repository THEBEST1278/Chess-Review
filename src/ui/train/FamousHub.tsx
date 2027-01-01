import { useState } from 'preact/hooks';
import { FAMOUS_GAMES } from '../../config/famousGames';
import { famousById, heroOf } from '../../lib/guess';
import { loadGuessBest, loadGuessRun } from './progress';
import type { TrainSession } from './Train';

export function FamousHub({ onStart }: { onStart: (s: TrainSession) => void }) {
  const [best] = useState(loadGuessBest);
  const [run] = useState(loadGuessRun);
  const going = run?.guesses.length ? famousById(run.id) : undefined;
  return (
    <div class="train-list">
      {going && (
        <div class="resume">
          <span>
            Unfinished: <strong>{going.title}</strong>
          </span>
          <button class="btn btn-primary" onClick={() => onStart({ kind: 'guess', id: going.id })}>
            Resume
          </button>
        </div>
      )}
      <p class="muted">Sit in the winner’s chair and guess each move they played. You score by finding it, or one that’s just as good.</p>
      <div class="famous-list">
        {FAMOUS_GAMES.map((g) => (
          <button key={g.id} type="button" class="famous-card" onClick={() => onStart({ kind: 'guess', id: g.id })}>
            <span class="famous-year">{g.year}</span>
            <span class="famous-text">
              <strong>{g.title}</strong>
              <span>
                <span class={`piece-dot piece-dot-${g.you}`} aria-hidden="true" /> Play as {heroOf(g)} · {g.to - g.from + 1} moves
              </span>
              <span class="muted">{g.story}</span>
            </span>
            {g.id in best && <span class="famous-best">{best[g.id]}%</span>}
          </button>
        ))}
      </div>
    </div>
  );
}
