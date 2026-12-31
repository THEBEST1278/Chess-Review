import { useEffect, useRef } from 'preact/hooks';
import { Board, type Arrow } from './Board';
import {
  BOARD_THEMES,
  DEFAULT_PREFS,
  PIECE_SETS,
  SKINS_3D,
  setBoardPrefs,
  useBoardPrefs,
  type AnimationSpeed,
  type BoardPrefs,
} from './boardPrefs';

/** Opening the panel from anywhere (top bar, review, game) without prop plumbing. */
export const OPEN_SETTINGS_EVENT = 'ply:board-settings';
export function openBoardSettings(): void {
  window.dispatchEvent(new Event(OPEN_SETTINGS_EVENT));
}

// A lively middlegame position for the preview: last move, an arrow and a badge.
const PREVIEW_FEN = 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP2BPPP/R2QKB1R w KQ - 0 8';
const PREVIEW_ARROWS: Arrow[] = [{ from: 'c4', to: 'd5', classification: 'best' }];

function Toggle({ label, hint, k }: { label: string; hint?: string; k: keyof BoardPrefs }) {
  const prefs = useBoardPrefs();
  return (
    <label class="switch settings-toggle">
      <input type="checkbox" checked={prefs[k] as boolean} onChange={(e) => setBoardPrefs({ [k]: (e.target as HTMLInputElement).checked })} />
      <span class="switch-track" aria-hidden="true" />
      <span class="settings-toggle-text">
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function BoardSettings({ onClose }: { onClose: () => void }) {
  const prefs = useBoardPrefs();
  const skin = SKINS_3D.find((s) => s.id === prefs.skin3d)!;
  const ownColors = prefs.view3d && skin.id !== 'classic';
  const closeRef = useRef<HTMLButtonElement>(null);
  const base = document.baseURI;

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
    };
  }, []);

  return (
    <div class="settings-backdrop" onClick={onClose}>
      <div class="settings card" role="dialog" aria-modal="true" aria-label="Board settings" onClick={(e) => e.stopPropagation()}>
        <header class="settings-head">
          <h2>Board settings</h2>
          <button ref={closeRef} type="button" class="btn btn-ghost icon" onClick={onClose} aria-label="Close settings">
            <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div class="settings-body">
          <div class="settings-preview">
            <Board fen={PREVIEW_FEN} orientation="white" lastMove={['c4', 'd5']} classification="best" arrows={PREVIEW_ARROWS} plyKey="preview" />
          </div>

          <div class="settings-options">
            <section>
              <h3>Board</h3>
              <div class="settings-row">
                <span>Style</span>
                <div class="seg" role="radiogroup" aria-label="Board style">
                  {[false, true].map((on) => (
                    <button key={String(on)} type="button" role="radio" aria-checked={prefs.view3d === on} class={prefs.view3d === on ? 'on' : ''} onClick={() => setBoardPrefs({ view3d: on })}>
                      {on ? '3D' : 'Flat'}
                    </button>
                  ))}
                </div>
              </div>
              {prefs.view3d && (
                <div class="swatches skins" role="radiogroup" aria-label="3D skin">
                  {SKINS_3D.map((s) => (
                    <button key={s.id} type="button" role="radio" aria-checked={skin === s} class={`swatch ${skin === s ? 'on' : ''}`} onClick={() => setBoardPrefs({ skin3d: s.id })}>
                      <span class="skin-dots" style={{ '--l': s.look[0], '--d': s.look[1], '--w': s.look[2], '--b': s.look[3] } as Record<string, string>} />
                      <span class="swatch-name">{s.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {prefs.view3d && <p class="muted settings-note">Drag an empty part of the board to look around.{ownColors && ` ${skin.name} has its own board colors, so the ones below are for the other boards.`}</p>}
              <div class="swatches" role="radiogroup" aria-label="Board colors">
                {BOARD_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={prefs.theme === t.id}
                    class={`swatch ${prefs.theme === t.id ? 'on' : ''}`}
                    onClick={() => setBoardPrefs({ theme: t.id })}
                    title={t.name}
                  >
                    <span class="swatch-board" style={{ '--l': t.light, '--d': t.dark } as Record<string, string>} />
                    <span class="swatch-name">{t.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  role="radio"
                  aria-checked={prefs.theme === 'custom'}
                  class={`swatch ${prefs.theme === 'custom' ? 'on' : ''}`}
                  onClick={() => setBoardPrefs({ theme: 'custom' })}
                  title="Custom"
                >
                  <span class="swatch-board" style={{ '--l': prefs.customLight, '--d': prefs.customDark } as Record<string, string>} />
                  <span class="swatch-name">Custom</span>
                </button>
              </div>
              {prefs.theme === 'custom' && (
                <div class="custom-colors">
                  <label>
                    <input type="color" value={prefs.customLight} onInput={(e) => setBoardPrefs({ customLight: (e.target as HTMLInputElement).value })} />
                    Light squares
                  </label>
                  <label>
                    <input type="color" value={prefs.customDark} onInput={(e) => setBoardPrefs({ customDark: (e.target as HTMLInputElement).value })} />
                    Dark squares
                  </label>
                </div>
              )}
            </section>

            <section>
              <h3>Pieces</h3>
              {prefs.view3d && <p class="muted settings-note">These are for the flat board. The 3D board has its own.</p>}
              <div class="piece-sets" role="radiogroup" aria-label="Piece set">
                {PIECE_SETS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={prefs.pieces === s.id}
                    class={`piece-set ${prefs.pieces === s.id ? 'on' : ''}`}
                    onClick={() => setBoardPrefs({ pieces: s.id })}
                    title={`${s.name} by ${s.author} (${s.license})`}
                  >
                    <span class="piece-set-imgs" aria-hidden="true">
                      <img src={new URL(`pieces/${s.id}/wN.svg`, base).href} alt="" loading="lazy" />
                      <img src={new URL(`pieces/${s.id}/bQ.svg`, base).href} alt="" loading="lazy" />
                    </span>
                    <span class="swatch-name">{s.name}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <h3>View</h3>
              <div class="settings-toggles">
                <Toggle k="coordinates" label="Coordinates" hint="a–h and 1–8 on the board" />
                <Toggle k="legalMoves" label="Legal move dots" hint="When you pick up a piece" />
                <Toggle k="highlightLastMove" label="Highlight last move" />
                <Toggle k="arrows" label="Best-move arrows" hint="In reviews" />
                <Toggle k="badges" label="Move badges on the board" hint="Brilliant, Blunder…" />
                <Toggle k="evalBar" label="Evaluation bar" hint="In reviews" />
                <Toggle k="sounds" label="Sounds" hint="Moves, checks, puzzles" />
                <Toggle k="premoves" label="Premoves" hint="Queue a move while Stockfish thinks" />
                <Toggle k="confirmMoves" label="Confirm moves" hint="In games, tap ✓ before a move counts" />
                <Toggle k="autoQueen" label="Always promote to a queen" hint="In games, without asking" />
              </div>
              <div class="settings-row">
                <span>Piece animation</span>
                <div class="seg" role="radiogroup" aria-label="Piece animation">
                  {(['off', 'fast', 'normal', 'slow'] as AnimationSpeed[]).map((a) => (
                    <button key={a} type="button" role="radio" aria-checked={prefs.animation === a} class={prefs.animation === a ? 'on' : ''} onClick={() => setBoardPrefs({ animation: a })}>
                      {a[0].toUpperCase() + a.slice(1)}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>

        <footer class="settings-foot">
          <button type="button" class="btn btn-ghost" onClick={() => setBoardPrefs(DEFAULT_PREFS)}>
            Reset to defaults
          </button>
          <button type="button" class="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </footer>
      </div>
    </div>
  );
}

export function SettingsButton({ class: cls = '' }: { class?: string }) {
  return (
    <button type="button" class={`btn icon ${cls}`} onClick={openBoardSettings} title="Board settings" aria-label="Board settings">
      <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    </button>
  );
}
