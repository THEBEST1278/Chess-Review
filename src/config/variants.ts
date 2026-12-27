/** Chess variants playable against the engine (Play → Variants). */
export interface Variant {
  id: string;
  name: string;
  tagline: string;
  /** Short rules, one per line. */
  rules: string[];
  startFen: string;
  /** Image in public/pieces, without the extension. */
  icon: string;
}

export const FROGS: Variant = {
  id: 'frogs',
  name: 'Frogs',
  tagline: 'Knights are gone. Each side gets two frogs.',
  rules: [
    'A frog can jump to any empty square on the board.',
    'A frog can’t capture anything, so it never gives check.',
    'Frogs can be captured, and they can jump in to block a check.',
    'Everything else is normal chess. A pawn can promote to a frog instead of a knight.',
  ],
  startFen: 'rfbqkbfr/pppppppp/8/8/8/8/PPPPPPPP/RFBQKBFR w KQkq - 0 1',
  icon: 'frog/wF',
};

export const VARIANTS: Variant[] = [FROGS];

export const variantById = (id: string | undefined): Variant | undefined => VARIANTS.find((v) => v.id === id);

/** The variant engine can't be interrupted, so every search is also capped in time. */
export const VARIANT_MAX_THINK_MS = 2500;
