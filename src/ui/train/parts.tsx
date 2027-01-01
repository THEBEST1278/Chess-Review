import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Color } from '../../lib/types';
import { openBoardSettings } from '../BoardSettings';
import { play } from '../sounds';
import { isTyping } from '../theme';

/** What is going on, right above the board where it is seen on phones too. */
export function TrainBar({ color, title, note, tone, quiet }: { color: Color; title: ComponentChildren; note?: ComponentChildren; tone?: 'good' | 'bad'; quiet?: boolean }) {
  // Heard as well; one mistake sounds once, even when its answer is shown next.
  const last = useRef(tone);
  useEffect(() => {
    if (tone && !quiet && (tone === 'good' || last.current !== 'bad')) play(tone, 120);
    last.current = tone;
  }, [tone, title]);
  return (
    <div class={`play-player train-bar ${tone ? 'train-' + tone : ''}`} aria-live="polite">
      <span class={`you-avatar piece-dot-${color}`} aria-hidden="true" />
      <div class="player-id">
        <span class="player-name">{title}</span>
        <span class="player-rating">{note}</span>
      </div>
    </div>
  );
}

export function useOrientation(color: Color) {
  const [flipped, setFlipped] = useState(false);
  const flip = () => setFlipped((f) => !f);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === 'f' || e.key === 'F') flip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return { orientation: (color === 'w') !== flipped ? ('white' as const) : ('black' as const), flip };
}

export function BoardButtons({ flip, onExit, children }: { flip: () => void; onExit: () => void; children?: ComponentChildren }) {
  return (
    <div class="play-buttons">
      {children}
      <button class="btn" onClick={flip} title="Flip board (F)">
        Flip
      </button>
      <button class="btn" onClick={openBoardSettings}>
        Board
      </button>
      <button class="btn btn-ghost" onClick={onExit}>
        Exit
      </button>
    </div>
  );
}

/** The way on, focused as it appears so Enter works. */
export function NextButton({ onClick, children }: { onClick: () => void; children: ComponentChildren }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  return (
    <button ref={button} class="btn btn-primary" onClick={onClick}>
      {children}
    </button>
  );
}
