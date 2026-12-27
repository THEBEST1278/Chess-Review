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
  /** The piece in the knight's place: a real knight or a frog. */
  knight: 'n' | 'f';
  /** 'stockfish' if every position is normal chess, 'fairy' if it needs the patched engine. */
  engine: 'stockfish' | 'fairy';
  /** Moved pieces may explode; no take-backs, or bad luck could be undone. */
  roulette?: boolean;
}

export const ROULETTE = {
  /** Chance that a moved piece explodes: one bullet, six chambers, a fresh spin every move. */
  chance: 1 / 6,
  /** Most pieces each side can lose to explosions in one game. */
  maxPerSide: 5,
};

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
  knight: 'f',
  engine: 'fairy',
};

export const RUSSIAN_ROULETTE: Variant = {
  id: 'roulette',
  name: 'Russian Roulette',
  tagline: 'Every piece you move might explode.',
  rules: [
    'Each time a piece moves, there’s a 1 in 6 chance it explodes and is gone. This goes for Stockfish too.',
    'The move still counts: if the piece captured something first, that’s gone as well.',
    `Each side can lose at most ${ROULETTE.maxPerSide} pieces to explosions per game.`,
    'Kings never explode, and neither does a piece that is all that shields its own king from check.',
    'No take-backs.',
  ],
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  icon: 'roulette/icon',
  knight: 'n',
  engine: 'stockfish',
  roulette: true,
};

export const VARIANTS: Variant[] = [FROGS, RUSSIAN_ROULETTE];

export const variantById = (id: string | undefined): Variant | undefined => VARIANTS.find((v) => v.id === id);

/** The variant engine can't be interrupted, so every search is also capped in time. */
export const VARIANT_MAX_THINK_MS = 2500;
