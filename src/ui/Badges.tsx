/** One button with a trophy; everything about badges stays behind it. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { BADGE_GROUPS, BADGES, type BadgeIcon, type BadgeInfo } from '../config/badges';
import { award, countEarned, factsOf, readEarned, spotlight, type Earned, type Facts } from '../lib/badges';
import { dayOf, readDaily } from '../lib/daily';
import { load, save } from '../lib/storage';
import { loadFeats } from './feats';
import { loadPast } from './pastGames';
import { loadTrophies } from './Play';
import { loadCards, loadEndgames, loadGuessBest, loadMistakes, loadRush, loadStats, savedProgress } from './train/progress';

const BADGES_KEY = 'badges';

function look(): { earned: Earned; facts: Facts } {
  const facts = factsOf({
    past: loadPast(),
    trophies: loadTrophies(),
    puzzles: savedProgress(),
    rush: loadRush().best,
    cards: loadCards(),
    endgames: loadEndgames(),
    mistakes: loadMistakes(),
    famous: loadGuessBest(),
    daily: readDaily(load<unknown>('daily', null), dayOf(new Date())),
    stats: loadStats(),
    feats: loadFeats(),
  });
  const had = readEarned(load<unknown>(BADGES_KEY, null));
  const earned = award(had, facts, Date.now());
  if (earned !== had) save(BADGES_KEY, earned);
  return { earned, facts };
}

const ICONS: Record<BadgeIcon, string> = {
  pawn: 'M7 20h10M8.5 20c.3-3 1.5-4.5 1.8-7h3.4c.3 2.5 1.5 4 1.8 7M9 13h6M12 4a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 12 4z',
  crown: 'M4 8l4 4 4-7 4 7 4-4-1.5 10h-13zM5.5 21h13',
  bolt: 'M13 3L5 13.5h6L10 21l9-11h-6.5z',
  clock: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8v4.5l3 2',
  tower: 'M7 4v4h10V4M10.3 4v2M13.7 4v2M8.5 8l-.8 9h8.6l-.8-9M6 20.5h12M7.7 17L6 20.5M16.3 17l1.7 3.5',
  globe: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM4 12h16M12 4c-5 5-5 11 0 16M12 4c5 5 5 11 0 16',
  people: 'M9 5a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM3.5 19c0-3 2.3-5 5.5-5s5.5 2 5.5 5M15.5 5.5a3 3 0 0 1 0 5.5M17 14.3c2.2.6 3.5 2.3 3.5 4.7',
  ladder: 'M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8',
  shield: 'M12 3l7.5 3v5.5c0 4.5-3 7.8-7.5 9.5-4.5-1.7-7.5-5-7.5-9.5V6zM8.8 12l2.3 2.3 4.2-4.6',
  puzzle: 'M5 8h4a2.3 2.3 0 1 1 4.5 0H18v4.3a2.3 2.3 0 1 0 0 4.4V20H5z',
  chart: 'M4 18l5.5-6 3.5 3.5L20 7M15 7h5v5',
  timer: 'M12 6.5a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM12 10v4M10 3h4M18 6l1.5 1.5',
  book: 'M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13',
  flag: 'M6 21V4M6 5c4-2.5 7 2 12 0v8.5c-5 2-8-2.5-12 0',
  bandage: 'M5 13.5L13.5 5a3.9 3.9 0 0 1 5.5 5.5L10.5 19A3.9 3.9 0 0 1 5 13.5zM12 10v.01M14 12v.01M10 12v.01M12 14v.01',
  scroll: 'M7 4h11v13a3 3 0 0 1-3 3H6a2.5 2.5 0 0 1-2-2.5V16h9v1.5M7 4v12M10.5 8h4.5M10.5 11.5h4.5',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  flame: 'M12.5 2.5c.6 3.8 5.8 6.2 5.8 11.5a6.3 6.3 0 0 1-12.6 0c0-2.6 1.3-4.3 2.6-5.7.2 1.6.8 2.5 1.7 3 .1-3.3.7-6.3 2.5-8.8z',
  gem: 'M7.5 4.5h9L21 10l-9 10.5L3 10zM3 10h18M9 10l3 10M15 10l-3 10M9 10l3-5.5 3 5.5',
  target: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 12v.01',
  magnifier: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20.5 20.5',
  dice: 'M5 5h14v14H5zM9 9v.01M15 9v.01M12 12v.01M9 15v.01M15 15v.01',
};

/** A scalloped edge. */
const EDGE = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * 2 * Math.PI;
  const r = i % 2 ? 29 : 31.5;
  return `${i ? 'L' : 'M'}${(32 + r * Math.sin(a)).toFixed(2)} ${(32 - r * Math.cos(a)).toFixed(2)}`;
}).join('') + 'Z';

const Medal = ({ badge, won }: { badge: BadgeInfo; won: boolean }) => (
  <span class={`medal ${won ? 'won' : ''}`} aria-hidden="true">
    <svg viewBox="0 0 64 64">
      <path class="medal-edge" d={EDGE} />
      <circle class="medal-face" cx="32" cy="32" r="24.5" />
      <g class="medal-icon" transform={badge.mark ? 'translate(21 12.5) scale(.92)' : 'translate(17.6 17.6) scale(1.2)'}>
        <path d={ICONS[badge.icon]} />
      </g>
      {badge.mark && (
        <text x="32" y="48" text-anchor="middle">
          {badge.mark}
        </text>
      )}
    </svg>
  </span>
);

const day = (at: number) => new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

function BadgeDialog({ onClose }: { onClose: () => void }) {
  const [{ earned, facts }] = useState(look);
  const [picked, setPicked] = useState(() => spotlight(earned, facts));
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Seen now.
    if (earned.fresh.length) save(BADGES_KEY, { ...earned, fresh: [] });
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
    };
  }, []);

  const won = (b: BadgeInfo) => b.id in earned.at;
  const have = Math.min(picked.want, picked.have(facts));
  return (
    <div class="settings-backdrop" onClick={onClose}>
      <div class="settings card badge-dialog" role="dialog" aria-modal="true" aria-label="Badges" onClick={(e) => e.stopPropagation()}>
        <header class="settings-head">
          <h2>
            Badges{' '}
            <span class="badge-count">
              {countEarned(earned)} of {BADGES.length}
            </span>
          </h2>
          <button ref={close} type="button" class="btn btn-ghost icon" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div class="badge-wall">
          {BADGE_GROUPS.map((g) => (
            <section key={g.name}>
              <h3>{g.name}</h3>
              <div class="badge-grid">
                {g.badges.map((b) => (
                  <button key={b.id} type="button" class={`badge-tile ${won(b) ? 'won' : ''} ${b === picked ? 'on' : ''}`} aria-pressed={b === picked} aria-label={`${b.name}, ${won(b) ? 'earned' : 'not earned yet'}`} onClick={() => setPicked(b)}>
                    <Medal badge={b} won={won(b)} />
                    <span>{b.name}</span>
                    {earned.fresh.includes(b.id) && <i class="badge-new">New</i>}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <footer class="badge-detail" aria-live="polite">
          <Medal badge={picked} won={won(picked)} />
          <div>
            <strong>{picked.name}</strong>
            <p>{picked.how}</p>
            {won(picked) ? (
              <span class="badge-earned">✓ Earned{earned.at[picked.id] > 0 && ` on ${day(earned.at[picked.id])}`}</span>
            ) : picked.want > 1 ? (
              <span class="badge-progress">
                <span class="status-bar">
                  <span class="status-fill" style={{ width: `${(have / picked.want) * 100}%` }} />
                </span>
                {have} of {picked.want}
              </span>
            ) : (
              <span class="muted">Not earned yet</span>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}

/** `screen` is whatever is open: new badges are looked for when it changes, so nothing interrupts a game. */
export function BadgeButton({ screen }: { screen: string }) {
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!open) setFresh(look().earned.fresh.length > 0);
  }, [screen, open]);
  const label = fresh ? 'Badges, something new' : 'Badges';
  return (
    <>
      <button type="button" class="btn icon btn-ghost badge-button" onClick={() => setOpen(true)} title="Badges" aria-label={label}>
        <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
          <path d="M7.5 4h9v5.5a4.5 4.5 0 0 1-9 0zM7.5 5.5H4c0 3 1.3 5 3.8 5.3M16.5 5.5H20c0 3-1.3 5-3.8 5.3M12 14v3M8.5 20h7M9.5 20c0-2 1-3 2.5-3s2.5 1 2.5 3" />
        </svg>
        {fresh && <i class="badge-dot" />}
      </button>
      {open && <BadgeDialog onClose={() => setOpen(false)} />}
    </>
  );
}
