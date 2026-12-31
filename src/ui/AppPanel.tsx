import { useEffect, useRef, useState } from 'preact/hooks';
import { PERSONAS } from '../config/personas';
import { backupName, collect, hasProgress, LAST_BACKUP_KEY, MAX_BACKUP_BYTES, readBackup, restore, summarize, writeBackup, type Backup, type Summary } from '../lib/backup';
import { load, save } from '../lib/storage';
import { askToInstall, device, useInstall, type Device } from './install';

const RESTORED = 'ply-restored';
/** Did this page just load with a restored backup? */
export function justRestored(): boolean {
  try {
    const yes = sessionStorage.getItem(RESTORED) === '1';
    sessionStorage.removeItem(RESTORED);
    return yes;
  } catch {
    return false;
  }
}

const day = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
const stored = () => {
  try {
    return collect(localStorage);
  } catch {
    return {};
  }
};

const STEPS: Record<Device, string[]> = {
  ios: ['Open Ply in Safari and tap Share (the square with an arrow; on newer iPhones it’s behind ⋯).', 'Scroll down and tap “Add to Home Screen”, then “Add”.'],
  android: ['Tap ⋮ at the top of Chrome.', 'Tap “Add to Home screen”, then “Install”.'],
  'mac-safari': ['Click “File” in the menu bar, then “Add to Dock”.'],
  firefox: ['Firefox can’t install Ply on a computer. Open it in Chrome or Edge and come back here.'],
  computer: ['In Chrome or Edge, click the install icon at the right end of the address bar.', 'No icon? Look for “Install” in the browser’s ⋮ or ⋯ menu.'],
};

/** Give the file to the person: iPhones ask where to put it, everything else downloads it. */
async function hand(text: string, name: string): Promise<boolean> {
  const file = new File([text], name, { type: 'application/json' });
  if (device() === 'ios' && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false; // changed their mind
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

const ROWS: [string, (s: Summary) => string][] = [
  ['Puzzle rating', (s) => (s.rating === null ? '–' : String(s.rating))],
  ['Puzzles solved', (s) => String(s.solved)],
  ['Best rush', (s) => String(s.rush)],
  ['Characters beaten', (s) => `${s.beaten} of ${PERSONAS.length}`],
  ['Rematches won', (s) => String(s.rematches)],
  ['Best daily streak', (s) => String(s.streak)],
  ['Games in Stats', (s) => String(s.games)],
  ['Your mistakes', (s) => String(s.mistakes)],
  ['Opening lines', (s) => String(s.lines)],
];

export const Credits = () => (
  <>
    Engine: <a href="https://github.com/nmrugg/stockfish.js">Stockfish.js</a> and <a href="https://github.com/fairy-stockfish/Fairy-Stockfish">Fairy-Stockfish</a> (GPL-3.0) · Openings:{' '}
    <a href="https://github.com/lichess-org/chess-openings">lichess-org/chess-openings</a> (CC0) · Puzzles: <a href="https://database.lichess.org/#puzzles">Lichess</a> (CC0) · Games: Chess.com and Lichess public APIs
  </>
);

export function AppPanel({ onClose }: { onClose: () => void }) {
  const { offline, canPrompt, installed } = useInstall();
  const closeRef = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [here, setHere] = useState(() => summarize(stored()));
  const [found, setFound] = useState<Backup | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [last, setLast] = useState(() => load(LAST_BACKUP_KEY, 0));

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  const backUp = async () => {
    const now = new Date();
    const data = stored();
    setMessage(null);
    if (!Object.keys(data).length) return setMessage({ text: 'There is nothing to back up yet.', bad: true });
    const name = backupName(now);
    if (!(await hand(writeBackup(data, now.getTime()), name))) return;
    save(LAST_BACKUP_KEY, now.getTime());
    setLast(now.getTime());
    setMessage({ text: `Saved as ${name}. Keep it somewhere safe.` });
  };

  const open = async (file: File | undefined) => {
    setMessage(null);
    setFound(null);
    if (!file) return;
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('That isn’t a Ply backup file.');
      const backup = readBackup(await file.text());
      setHere(summarize(stored()));
      setFound(backup);
    } catch (e) {
      setMessage({ text: (e as Error).message, bad: true });
    }
  };

  const replace = () => {
    try {
      restore(localStorage, found!.data);
      try {
        sessionStorage.setItem(RESTORED, '1');
      } catch {
        /* only a message is lost */
      }
      location.reload();
    } catch (e) {
      setFound(null);
      setMessage({ text: (e as Error).message, bad: true });
    }
  };
  const theirs = found && summarize(found.data);

  return (
    <div class="settings-backdrop" onClick={onClose}>
      <div class="settings app-panel card" role="dialog" aria-modal="true" aria-label="App and backup" onClick={(e) => e.stopPropagation()}>
        <header class="settings-head">
          <h2>App and backup</h2>
          <button ref={closeRef} type="button" class="btn btn-ghost icon" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div class="app-panel-body">
          <section>
            <h3>{installed ? 'Ply is installed' : 'Install Ply as an app'}</h3>
            {!installed && <p>It gets its own icon and opens full screen.</p>}
            {canPrompt ? (
              <button type="button" class="btn btn-primary" onClick={askToInstall}>
                Install Ply
              </button>
            ) : (
              !installed && (
                <ol>
                  {STEPS[device()].map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ol>
              )
            )}
            {!installed && device() === 'ios' && <p class="muted">On an iPhone or iPad the app starts out empty. To bring your progress along, save a backup here first, then open it in the app.</p>}
            <p class={`offline-state is-${offline}`} role="status">
              {offline === 'ready'
                ? '✓ Works without internet. Looking up games and playing online still need it.'
                : offline === 'saving'
                  ? 'Saving a copy for when you’re offline (about 6 MB)…'
                  : offline === 'failed'
                    ? 'The offline copy couldn’t be saved. Ply tries again next time you open it.'
                    : 'This browser can’t save Ply for offline use.'}
            </p>
          </section>

          <section>
            <h3>Backup</h3>
            <p>Your puzzles, stats, mistakes, openings, wins and settings are only in this browser. Save them to a file to keep them safe, or to move them to another device.</p>
            <div class="app-panel-buttons">
              <button type="button" class="btn btn-primary" onClick={backUp}>
                Save a backup
              </button>
              <button type="button" class="btn" onClick={() => picker.current?.click()}>
                Open a backup
              </button>
              <input
                ref={picker}
                type="file"
                accept=".json,application/json"
                hidden
                aria-label="Backup file"
                onChange={(e) => {
                  const input = e.target as HTMLInputElement;
                  open(input.files?.[0]);
                  input.value = ''; // so the same file can be picked again
                }}
              />
            </div>
            {message && (
              <p class={message.bad ? 'error' : 'app-panel-good'} role="status">
                {message.text}
              </p>
            )}
            {found && theirs && (
              <div class="restore">
                <table>
                  <thead>
                    <tr>
                      <td />
                      <th scope="col">Here now</th>
                      <th scope="col">Backup{found.savedAt ? <small>{day(found.savedAt)}</small> : null}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ROWS.map(([label, show]) => (
                      <tr key={label}>
                        <th scope="row">{label}</th>
                        <td>{show(here)}</td>
                        <td>{show(theirs)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p>{hasProgress(here) ? 'The backup replaces what is here now. It doesn’t add the two together.' : 'There is nothing here yet, so nothing gets lost.'}</p>
                <div class="app-panel-buttons">
                  <button type="button" class={`btn ${hasProgress(here) ? 'btn-danger' : 'btn-primary'}`} onClick={replace}>
                    {hasProgress(here) ? 'Replace with the backup' : 'Load the backup'}
                  </button>
                  <button type="button" class="btn btn-ghost" onClick={() => setFound(null)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            <p class="muted">{last ? `Last backup: ${day(last)}. ` : ''}Your Lichess login is not in the file, so you log in again on a new device.</p>
          </section>

          <section>
            <h3>About Ply</h3>
            <p>Everything runs in your browser. Nothing is uploaded, and there is no account and no tracking.</p>
            <p class="muted">
              <Credits />
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
