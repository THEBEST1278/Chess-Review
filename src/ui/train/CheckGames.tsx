import { useEffect, useRef, useState } from 'preact/hooks';
import type { EngineFlavor } from '../../engine/pool';
import { SiteError } from '../../lib/games';
import { SITES } from '../../lib/sites';
import { load } from '../../lib/storage';
import { useLiveGame } from '../liveGame';
import { checkGames, type CheckProgress } from './checkGames';

const GAMES = 5;

/** Runs the latest games through Stockfish, for the mistakes to practice and the stats. */
export function CheckGames({ label, flavor, onBusy, onDone }: { label: string; flavor: EngineFlavor; onBusy?: (busy: boolean) => void; onDone: () => void }) {
  const [progress, setProgress] = useState<CheckProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const work = useRef<AbortController | null>(null);
  const live = useLiveGame();

  // Leaving stops the check; games already done are kept. So does a live game: no engine then.
  useEffect(() => () => work.current?.abort(), []);
  useEffect(() => {
    if (live) work.current?.abort();
  }, [live]);

  const accounts = Object.values(SITES).flatMap((site) => {
    const username = load<unknown>(site.userKey, '');
    return typeof username === 'string' && username ? [{ site, username }] : [];
  });

  const check = async (account: (typeof accounts)[number]) => {
    const ctl = (work.current = new AbortController());
    setBusy(true);
    onBusy?.(true);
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
    onBusy?.(false);
    onDone();
  };

  const percent = progress ? ((progress.game - 1 + progress.part) / progress.games) * 100 : 0;
  return (
    <div class="setup-row">
      <span class="setup-label">{label}</span>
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
  );
}
