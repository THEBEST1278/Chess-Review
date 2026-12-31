import { useEffect, useRef, useState } from 'preact/hooks';
import type { EngineFlavor } from '../../engine/pool';
import { SiteError } from '../../lib/games';
import { playersOf, toPractice } from '../../lib/mistakes';
import { SITES } from '../../lib/sites';
import { load, save } from '../../lib/storage';
import { useLiveGame } from '../liveGame';
import { checkGames, type CheckProgress } from './checkGames';
import { forgetPlayer, loadMistakes } from './progress';
import type { TrainSession } from './Train';

const GAMES = 5;
const PICK_KEY = 'mistakePlayer';

export function MistakeHub({ flavor, onStart }: { flavor: EngineFlavor; onStart: (s: TrainSession) => void }) {
  const [all, setAll] = useState(loadMistakes);
  const [picked, setPicked] = useState<string | null>(() => load(PICK_KEY, null));
  const [progress, setProgress] = useState<CheckProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const work = useRef<AbortController | null>(null);
  const live = useLiveGame();

  // Leaving stops the check; games already done are kept. So does a live game: no engine then.
  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => {
    if (live) work.current?.abort();
  }, [live]);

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
  const accounts = Object.values(SITES).flatMap((site) => {
    const username = load<unknown>(site.userKey, '');
    return typeof username === 'string' && username ? [{ site, username }] : [];
  });

  const check = async (account: (typeof accounts)[number]) => {
    const ctl = (work.current = new AbortController());
    setBusy(true);
    setNote(null);
    setProgress(null);
    let text: string | null = null;
    try {
      const { games, found } = await checkGames(account.site, account.username, GAMES, flavor, ctl.signal, setProgress);
      text = !games ? 'No new games to check.' : `Checked ${games} game${games === 1 ? '' : 's'}: ${found ? `${found} mistake${found === 1 ? '' : 's'} to practice.` : 'no mistakes. Nice!'}`;
    } catch (e) {
      if (!ctl.signal.aborted) text = e instanceof SiteError ? e.message : `Something went wrong: ${(e as Error).message}`;
    }
    setNote(text);
    setBusy(false);
    setAll(loadMistakes());
  };

  const percent = progress ? ((progress.game - 1 + progress.part) / progress.games) * 100 : 0;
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

      <div class="setup-row">
        <span class="setup-label">Find mistakes in your last games</span>
        {busy ? (
          <>
            <div class="status status-analyzing mistake-check" role="status">
              <div class="status-bar">
                <div class="status-fill" style={{ width: `${percent}%` }} />
              </div>
              <span>{progress ? `Game ${progress.game} of ${progress.games} · ${progress.found} found` : 'Loading your games…'}</span>
            </div>
            <button class="btn" onClick={() => work.current?.abort()}>
              Stop
            </button>
          </>
        ) : accounts.length ? (
          <div class="play-actions mistake-accounts">
            {accounts.map((a) => (
              <button key={a.site.id} class="btn" disabled={!!live} onClick={() => check(a)}>
                Check {GAMES} {a.site.name} games of {a.username}
              </button>
            ))}
          </div>
        ) : (
          <span class="muted">Look yourself up under Your games first.</span>
        )}
        {note && (
          <span class="muted" role="status">
            {note}
          </span>
        )}
      </div>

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
