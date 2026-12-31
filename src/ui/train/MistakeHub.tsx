import { useState } from 'preact/hooks';
import type { EngineFlavor } from '../../engine/pool';
import { playersOf, toPractice } from '../../lib/mistakes';
import { load, save } from '../../lib/storage';
import { CheckGames } from './CheckGames';
import { forgetPlayer, loadMistakes } from './progress';
import type { TrainSession } from './Train';

const PICK_KEY = 'mistakePlayer';

export function MistakeHub({ flavor, onStart }: { flavor: EngineFlavor; onStart: (s: TrainSession) => void }) {
  const [all, setAll] = useState(loadMistakes);
  const [picked, setPicked] = useState<string | null>(() => load(PICK_KEY, null));
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const players = playersOf(all);
  const player = players.includes(picked ?? '') ? picked : players.length === 1 ? players[0] : null;
  const pick = (p: string | null) => {
    setPicked(p);
    save(PICK_KEY, p);
    setConfirm(false);
  };
  const now = Date.now();
  const ready = toPractice(all, player, now);
  const kept = all.filter((m) => !m.gone && (!player || m.player === player)).length;
  return (
    <div class="play-setup">
      {players.length > 1 && (
        <div class="chips train-chips" role="group" aria-label="Whose mistakes">
          {[null, ...players].map((p) => (
            <button key={p ?? ''} type="button" class={`chip ${p === player ? 'on' : ''}`} aria-pressed={p === player} onClick={() => pick(p)}>
              {p ?? 'Everyone'}
            </button>
          ))}
        </div>
      )}
      {ready.length > 0 ? (
        <button class="btn btn-primary btn-lg" disabled={busy} onClick={() => onStart({ kind: 'mistakes', player })}>
          Practice {ready.length} mistake{ready.length === 1 ? '' : 's'}
        </button>
      ) : (
        <span class="muted">{kept ? `All ${kept} practiced for now. They come back over the next days.` : 'Every game you review adds its mistakes here, as puzzles. Or let Ply look through your latest games.'}</span>
      )}

      <CheckGames label="Find mistakes in your last games" flavor={flavor} onBusy={setBusy} onDone={() => setAll(loadMistakes())} />

      {player && kept > 0 && !busy && (
        <button
          class={`btn btn-sm ${confirm ? 'btn-danger' : 'btn-ghost'}`}
          onClick={() => {
            if (!confirm) return setConfirm(true);
            forgetPlayer(player);
            setConfirm(false);
            setAll(loadMistakes());
          }}
        >
          {confirm ? `Really delete all ${kept}?` : `Delete the mistakes of ${player}`}
        </button>
      )}
    </div>
  );
}
