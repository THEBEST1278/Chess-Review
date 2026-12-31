import { useEffect, useRef } from 'preact/hooks';

/** The move is on the board, but only counts after the ✓. */
export function ConfirmMove({ top, onYes, onNo }: { top: boolean; onYes: () => void; onNo: () => void }) {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => yes.current?.focus({ preventScroll: true }), []); // Enter plays it
  const no = useRef(onNo);
  no.current = onNo;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      no.current();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div class={`confirm-move ${top ? 'confirm-top' : ''}`} role="group" aria-label="Play this move?">
      <button type="button" class="btn" onClick={onNo} aria-label="Take it back">
        ✕
      </button>
      <button ref={yes} type="button" class="btn btn-primary" onClick={onYes} aria-label="Play this move">
        ✓
      </button>
    </div>
  );
}
