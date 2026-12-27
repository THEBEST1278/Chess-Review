/** The playground: a variant made from any starting position and any mix of rules. */
import { ATOMIC, METEORS, ROULETTE, RUSSIAN_ROULETTE, SNAIL_EVERY, variantById, type Variant } from '../config/variants';
import type { Color } from './types';
import { inCheck, parseFen, replayVariant, squareIndex, type Position } from './variantRules';

export interface CustomRules {
  atomic: boolean;
  meteors: boolean;
  roulette: boolean;
}

export interface CustomSetup {
  /** Pieces, as in the first field of a FEN (f = frog, w = wildebeest, l = snail). */
  board: string;
  rules: CustomRules;
}

export const START_BOARD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
export const KINGS_ONLY = '4k3/8/8/8/8/8/8/4K3';
export const NEW_SETUP: CustomSetup = { board: START_BOARD, rules: { atomic: false, meteors: false, roulette: false } };
export const CUSTOM_ID = 'custom';

const has = (board: string, letters: RegExp) => letters.test(board);

/** Full FEN: White moves first, and a king and rook on their usual squares may castle. */
export function customFen(board: string): string {
  const p = parseFen(`${board} w - - 0 1`, { knight: 'n' });
  const on = (square: number, type: string, color: Color) => p.board[square]?.type === type && p.board[square]?.color === color;
  const castling = (['w', 'b'] as const)
    .map((c) => {
      const home = c === 'w' ? 0 : 56;
      if (!on(home + 4, 'k', c)) return '';
      const sides = (on(home + 7, 'r', c) ? 'k' : '') + (on(home, 'r', c) ? 'q' : '');
      return c === 'w' ? sides.toUpperCase() : sides;
    })
    .join('');
  return `${board} w ${castling || '-'} - 0 1`;
}

/** The rules in play, in plain words. */
export function customRules({ board, rules }: CustomSetup): string[] {
  return [
    !rules.atomic && !rules.meteors && !rules.roulette && 'Normal chess rules: checkmate the king to win. White moves first.',
    rules.atomic && 'Atomic: a capture blows up both pieces and everything on the squares around them, except pawns. Blow up the enemy king to win.',
    rules.meteors && 'Meteors: every 2 to 3 moves, one destroys a random square. Never the back rows or a king.',
    rules.roulette && `Russian Roulette: every piece that moves has a 1 in 6 chance of exploding. Kings are safe, and each side loses at most ${ROULETTE.maxPerSide} this way.`,
    has(board, /f/i) && 'Frogs jump to any empty square, but can’t capture.',
    has(board, /w/i) && 'Wildebeests move like a knight, or jump three squares and one to the side.',
    has(board, /l/i) && `Snails crawl at the enemy king every ${SNAIL_EVERY} moves and crush what’s in the way. Nothing can hurt them. If one reaches your king, you lose.`,
    (rules.meteors || rules.roulette) && 'No take-backs.',
  ].filter((r) => r !== false);
}

export function customVariant(setup: CustomSetup): Variant {
  const { board, rules } = setup;
  const names = [rules.atomic && ATOMIC, rules.meteors && METEORS, rules.roulette && RUSSIAN_ROULETTE].filter((v) => !!v);
  return {
    id: CUSTOM_ID,
    name: names.length ? `Custom · ${names.map((v) => v.name).join(' + ')}` : 'Custom',
    tagline: 'Your pieces, your rules.',
    howTo: customRules(setup),
    startFen: customFen(board),
    icon: 'custom/icon',
    knight: 'n',
    promotions: ['q', 'r', 'b', 'n', 'f', 'w'],
    engine: 'fairy',
    engineId: rules.atomic ? 'customatomic' : 'custom',
    atomic: rules.atomic,
    meteors: rules.meteors,
    roulette: rules.roulette,
    snails: has(board, /l/i),
    noTakeBack: rules.meteors || rules.roulette,
  };
}

/** The variant a saved game was played with; undefined for normal chess (or one that no longer exists). */
export const variantOf = (g: { variant?: string; custom?: CustomSetup }): Variant | undefined => (g.custom ? customVariant(g.custom) : variantById(g.variant));

/** The board as 64 letters, a1 first; '1' is empty. */
const spread = (board: string) => board.replace(/\d/g, (n) => '1'.repeat(Number(n))).split('/').reverse().join('').split('');
const gather = (squares: string[]) =>
  Array.from({ length: 8 }, (_, i) => squares.slice(56 - i * 8, 64 - i * 8).join('').replace(/1+/g, (gap) => String(gap.length))).join('/');

/** Put a piece on a square (null: empty it). A king or snail moves there, since there can only be one. */
export function placePiece(board: string, square: string, letter: string | null): string {
  const squares = spread(board).map((x) => (letter && /[kl]/i.test(letter) && x === letter ? '1' : x));
  squares[squareIndex(square)] = letter ?? '1';
  return gather(squares);
}

/** Black gets the same army as White, on the opposite side. */
export function mirrored(board: string): string {
  const squares = spread(board).map((x) => (x === x.toLowerCase() ? '1' : x));
  // Anything White has on both a square and its mirror image stays White's.
  return gather(squares.map((x, s) => (x === '1' && squares[s ^ 56] !== '1' ? squares[s ^ 56].toLowerCase() : x)));
}

/** Is this really a setup? (It comes from localStorage.) */
export function isSetup(x: CustomSetup | null | undefined): x is CustomSetup {
  if (typeof x?.board !== 'string' || !x.rules || typeof x.rules !== 'object') return false;
  const rows = x.board.split('/');
  return rows.length === 8 && rows.every((r) => /^[1-8kqrbnpfwl]+$/i.test(r) && r.replace(/\d/g, (n) => '1'.repeat(Number(n))).length === 8);
}

/** Too many frogs have more moves than the engine can list. */
const MAX_FROGS = 10;

/** What stops this setup from being played, or null if it's fine. */
export function setupProblem(setup: CustomSetup): string | null {
  const variant = customVariant(setup);
  let p: Position;
  try {
    p = parseFen(variant.startFen, variant);
  } catch {
    return 'This board can’t be read.';
  }
  const count = (type: string, color: Color) => p.board.filter((x) => x?.type === type && x.color === color).length;
  for (const [color, name] of [['w', 'White'], ['b', 'Black']] as const) {
    if (!count('k', color)) return `${name} needs a king.`;
    if (count('k', color) > 1) return `${name} can only have one king.`;
    if (count('f', color) > MAX_FROGS) return `${name} can have at most ${MAX_FROGS} frogs.`;
    if (count('l', color) > 1) return `${name} can only have one snail.`;
  }
  if (p.board.some((x, s) => x?.type === 'p' && (s < 8 || s > 55))) return 'Pawns can’t start on the first or last row.';
  if (inCheck(p, 'b')) return 'White moves first and could take Black’s king right away. Move it or block the check.';
  const { result } = replayVariant(variant.startFen, [], variant);
  if (result?.reason === 'insufficient') return 'Nobody could ever win this. Add some more pieces.';
  if (result?.reason === 'checkmate') return 'White is already checkmated.';
  if (result) return 'White has no legal move.';
  return null;
}
