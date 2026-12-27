import type { Rules } from '../lib/variantRules';

/** Chess variants playable against the engine (Play → Variants). */
export interface Variant extends Rules {
  id: string;
  name: string;
  tagline: string;
  /** Short rules, one per line. */
  howTo: string[];
  startFen: string;
  /** Image in public/pieces, without the extension. */
  icon: string;
  /** 'stockfish' if every position is normal chess, 'fairy' if it needs the patched engine. */
  engine: 'stockfish' | 'fairy';
  /** Moved pieces may explode. */
  roulette?: boolean;
  /** Both sides only see the squares their pieces reach. */
  fog?: boolean;
  /** One pawn per side is secretly a queen; each game has its own starting position. */
  secretQueen?: boolean;
  /** Where taking a move back would undo bad luck or give free information. */
  noTakeBack?: boolean;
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
  howTo: [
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
  howTo: [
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
  noTakeBack: true,
};

export const FOG_OF_WAR: Variant = {
  id: 'fog',
  name: 'Fog of War',
  tagline: 'You only see what your pieces can reach.',
  howTo: [
    'You see your own pieces, every square they can move to, and the squares your pawns attack. The rest is fog.',
    'There’s no check or checkmate, and no warning. Capture the enemy king to win.',
    'You can move into danger without knowing, and castling out of or through an attack is allowed.',
    'If a pawn can’t move forward, something in the fog is blocking it.',
    'Stockfish plays in the same fog: it only knows what its own pieces have seen, and guesses the rest.',
    'No take-backs. After the game you can replay it without the fog.',
  ],
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  icon: 'fog/icon',
  knight: 'n',
  kingCapture: true,
  engine: 'fairy',
  fog: true,
  noTakeBack: true,
};

export const SECRET_QUEEN: Variant = {
  id: 'secret',
  name: 'Secret Queen',
  tagline: 'One of your pawns is a queen. Which one?',
  howTo: [
    'One random pawn on each side is secretly a queen. It looks like any other pawn.',
    'You’re not told which one is yours. You’ll know when you see it can move like a queen.',
    'It keeps its disguise as long as it moves like a pawn. A queen move, or a check no pawn could give, exposes it.',
    'Stockfish isn’t told about yours either: to it, that’s a pawn until it’s exposed.',
    'Everything else is normal chess. If your king can’t go somewhere for no clear reason, be suspicious.',
    'No take-backs.',
  ],
  startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  icon: 'secret/icon',
  knight: 'n',
  engine: 'stockfish',
  secretQueen: true,
  noTakeBack: true,
};

/** The snails crawl after every this many full moves. */
export const SNAIL_EVERY = 3;

export const SNAIL_CHESS: Variant = {
  id: 'snail',
  name: 'Snail Chess',
  tagline: 'An immortal snail is hunting your king.',
  howTo: [
    'Each side has an immortal snail. It crawls straight for the enemy king, all by itself.',
    `After every ${SNAIL_EVERY} moves by both sides, each snail moves one square. A ring shows where it goes next.`,
    'If a snail touches your king, you lose. If both kings are caught at once, it’s a draw.',
    'Snails crush any piece in their way, including their own side’s.',
    'Snails can’t be captured or passed through. Only knights can jump over them.',
    'Everything else is normal chess, and checkmate still wins.',
  ],
  startFen: 'rnbqkbnr/pppppppp/8/l7/L7/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  icon: 'snail/icon',
  knight: 'n',
  engine: 'fairy',
  snails: true,
};

/** In the fog, stronger levels think about several guesses of the hidden board and go with the majority. */
export const fogGuesses = (level: number) => (level >= 7 ? 5 : level >= 4 ? 3 : 1);

export const VARIANTS: Variant[] = [FROGS, RUSSIAN_ROULETTE, FOG_OF_WAR, SECRET_QUEEN, SNAIL_CHESS];

export const variantById = (id: string | undefined): Variant | undefined => VARIANTS.find((v) => v.id === id);

/** The variant engine can't be interrupted, so every search is also capped in time. */
export const VARIANT_MAX_THINK_MS = 2500;
