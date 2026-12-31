import { h } from 'preact';
import { useEffect } from 'preact/hooks';
import { ROLES } from './Board';

/** Asks what a pawn becomes; null if the player thinks better of it. */
export function PromotionPicker({ color, letters, onPick }: { color: 'white' | 'black'; letters: string[]; onPick: (letter: string | null) => void }) {
  // Esc cancels the picker (and nothing else: it must not also leave a side line).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onPick(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onPick]);
  return (
    <div class="promo-backdrop" onClick={() => onPick(null)}>
      <div class={`promo cg-wrap ${letters.length > 4 ? 'promo-many' : ''}`} role="dialog" aria-label="Promote to" onClick={(e) => e.stopPropagation()}>
        {letters.map((letter) => (
          <button key={letter} type="button" class="promo-btn" onClick={() => onPick(letter)} aria-label={`Promote to ${ROLES[letter]}`}>
            {/* chessground's <piece> element, so its piece-set CSS draws the icon */}
            {h('piece', { class: `${ROLES[letter]} ${color}` })}
          </button>
        ))}
      </div>
    </div>
  );
}
