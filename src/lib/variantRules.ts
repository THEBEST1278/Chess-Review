/**
 * Rules for the variants, which chess.js can't play. A frog ('f') moves to any
 * empty square and never captures (so it attacks nothing); a wildebeest ('w')
 * moves like a knight or one square longer; all other pieces are normal. In Russian Roulette a moved piece may explode, written as a '*'
 * after the move ("g1f3*") so a saved game replays the same way; a meteor is
 * written as the square it hit ("g1f3@d5"). Checked against the engine's move generator in
 * tests/variants.test.ts.
 */
import { METEOR_GAP, ROULETTE, SNAIL_EVERY } from '../config/variants';
import type { PlayResult } from './play';
import type { Ply } from './pgn';
import type { Color } from './types';

/** How a variant differs from normal chess. */
export interface Rules {
  /** What stands in the knight's place, for promotions. */
  knight: 'n' | 'f' | 'w';
  /** What pawns can become, if more than queen, rook, bishop and the knight's stand-in. */
  promotions?: string[];
  /** No check or mate: the king may be left hanging, and capturing it wins. */
  kingCapture?: boolean;
  /** Immortal snails ('l' in a FEN) crawl toward the enemy king and crush whatever they reach. */
  snails?: boolean;
  /** Every capture blows up everything around it but pawns; blowing up the enemy king wins. */
  atomic?: boolean;
  /** Now and then a meteor destroys whatever is on a random square. */
  meteors?: boolean;
}

/** `secret` marks a queen still disguised as a pawn ('s' in a FEN). */
type Piece = { type: string; color: Color; secret?: boolean };

export interface Position {
  /** 64 squares, a1 = 0, h8 = 63. */
  board: (Piece | null)[];
  turn: Color;
  /** Subset of "KQkq". */
  castling: string;
  ep: number | null;
  halfmove: number;
  fullmove: number;
  rules: Rules;
  /** Pieces the snails crushed, or that blew up, just before this position. */
  destroyed?: Destroyed[];
}

export interface Destroyed {
  by: 'blast' | 'snail' | 'meteor';
  type: string;
  color: Color;
  square: number;
}

export interface VariantMove {
  from: number;
  to: number;
  piece: string;
  captured?: string;
  promotion?: string;
  /** Made by a queen disguised as a pawn. */
  secret?: boolean;
}

const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...ORTHOGONAL, ...DIAGONAL];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const RAYS: Record<string, number[][]> = { r: ORTHOGONAL, b: DIAGONAL, q: ALL };
const CAMEL = [[1, 3], [3, 1], [-1, 3], [-3, 1], [1, -3], [3, -1], [-1, -3], [-3, -1]];
const STEPS: Record<string, number[][]> = { n: KNIGHT, w: [...KNIGHT, ...CAMEL], k: ALL };

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const at = (file: number, rank: number) => (file < 0 || file > 7 || rank < 0 || rank > 7 ? -1 : rank * 8 + file);
export const squareName = (s: number) => 'abcdefgh'[s % 8] + (Math.floor(s / 8) + 1);
export const squareIndex = (name: string) => at(name.charCodeAt(0) - 97, Number(name[1]) - 1);
export const moveUci = (m: VariantMove) => squareName(m.from) + squareName(m.to) + (m.promotion ?? '');

export function parseFen(fen: string, rules: Rules): Position {
  const [placement, turn, castling, ep, half, full] = fen.split(' ');
  const board: (Piece | null)[] = Array(64).fill(null);
  placement.split('/').forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else {
        const type = ch.toLowerCase();
        const color = ch === type ? 'b' : 'w';
        board[at(file++, 7 - i)] = type === 's' ? { type: 'q', color, secret: true } : { type, color };
      }
    }
  });
  return {
    board,
    turn: turn === 'b' ? 'b' : 'w',
    castling: !castling || castling === '-' ? '' : castling,
    ep: !ep || ep === '-' ? null : squareIndex(ep),
    halfmove: Number(half) || 0,
    fullmove: Number(full) || 1,
    rules,
  };
}

export function toFen(p: Position): string {
  const rows: string[] = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const x = p.board[at(file, rank)];
      if (!x) {
        empty++;
        continue;
      }
      const letter = x.secret ? 's' : x.type;
      row += (empty || '') + (x.color === 'w' ? letter.toUpperCase() : letter);
      empty = 0;
    }
    rows.push(row + (empty || ''));
  }
  return `${rows.join('/')} ${p.turn} ${p.castling || '-'} ${p.ep === null ? '-' : squareName(p.ep)} ${p.halfmove} ${p.fullmove}`;
}

export function attacked(board: Position['board'], square: number, by: Color): boolean {
  const file = square % 8;
  const rank = Math.floor(square / 8);
  const is = (s: number, types: string) => s >= 0 && board[s]?.color === by && types.includes(board[s]!.type);
  const back = by === 'w' ? -1 : 1;
  if (is(at(file - 1, rank + back), 'p') || is(at(file + 1, rank + back), 'p')) return true;
  for (const type of Object.keys(STEPS)) for (const [df, dr] of STEPS[type]) if (is(at(file + df, rank + dr), type)) return true;
  for (const [dirs, types] of [[ORTHOGONAL, 'rq'], [DIAGONAL, 'bq']] as const) {
    for (const [df, dr] of dirs) {
      for (let i = 1; ; i++) {
        const s = at(file + df * i, rank + dr * i);
        if (s < 0) break;
        if (!board[s]) continue;
        if (is(s, types)) return true;
        break;
      }
    }
  }
  return false;
}

export const kingOf = (p: Position, color: Color) => p.board.findIndex((x) => x?.type === 'k' && x.color === color);

/** Would `color`'s king be in check on this square? In atomic, a king next to the other king can't be touched. */
function threatened(p: Position, square: number, color: Color): boolean {
  if (p.rules.atomic && distance(square, kingOf(p, other(color))) <= 1) return false;
  return attacked(p.board, square, other(color));
}

/** Always false when kings can be captured: then there is no such thing as check. */
export function inCheck(p: Position, color: Color = p.turn): boolean {
  if (p.rules.kingCapture) return false;
  const king = kingOf(p, color);
  return king >= 0 && threatened(p, king, color);
}

/** Moves by piece movement alone, ignoring checks. */
export function pseudoMoves(p: Position): VariantMove[] {
  const moves: VariantMove[] = [];
  const us = p.turn;
  p.board.forEach((x, from) => {
    if (!x || x.color !== us) return;
    const file = from % 8;
    const rank = Math.floor(from / 8);
    const add = (to: number) => moves.push({ from, to, piece: x.type, captured: p.board[to]?.type, ...(x.secret && { secret: true }) });
    if (x.type === 'f') {
      p.board.forEach((target, to) => !target && add(to));
    } else if (x.type === 'p') {
      const up = us === 'w' ? 1 : -1;
      const pawn = (to: number, captured?: string) => {
        if (to < 8 || to > 55) for (const promotion of p.rules.promotions ?? ['q', p.rules.knight, 'r', 'b']) moves.push({ from, to, piece: 'p', captured, promotion });
        else moves.push({ from, to, piece: 'p', captured });
      };
      const one = at(file, rank + up);
      if (one >= 0 && !p.board[one]) {
        pawn(one);
        const two = at(file, rank + 2 * up);
        if (rank === (us === 'w' ? 1 : 6) && !p.board[two]) pawn(two);
      }
      for (const df of [-1, 1]) {
        const to = at(file + df, rank + up);
        if (to < 0) continue;
        if (p.board[to] && p.board[to]!.color !== us) pawn(to, p.board[to]!.type);
        else if (to === p.ep) pawn(to, p.board[at(file + df, rank)]?.type);
      }
    } else if (STEPS[x.type]) {
      for (const [df, dr] of STEPS[x.type]) {
        const to = at(file + df, rank + dr);
        if (to >= 0 && p.board[to]?.color !== us) add(to);
      }
    } else {
      for (const [df, dr] of RAYS[x.type] ?? []) {
        for (let i = 1; ; i++) {
          const to = at(file + df * i, rank + dr * i);
          if (to < 0 || p.board[to]?.color === us) break;
          add(to);
          if (p.board[to]) break;
        }
      }
    }
  });

  // Castling: nothing in between, and the king never on or through an attacked square.
  const home = us === 'w' ? 0 : 56;
  const empty = (...files: number[]) => files.every((f) => !p.board[home + f]);
  // (With king capture there are no checks, so castling through an attack is allowed.)
  const safe = (...files: number[]) => p.rules.kingCapture || files.every((f) => !threatened(p, home + f, us));
  const right = (side: string) => p.castling.includes(us === 'w' ? side.toUpperCase() : side);
  if (right('k') && empty(5, 6) && safe(4, 5, 6)) moves.push({ from: home + 4, to: home + 6, piece: 'k' });
  if (right('q') && empty(1, 2, 3) && safe(4, 3, 2)) moves.push({ from: home + 4, to: home + 2, piece: 'k' });
  return p.rules.snails ? moves.filter((m) => m.captured !== 'l') : moves;
}

/** Corner and king squares whose first move or capture ends a castling right. */
const CASTLING_SQUARES: Record<number, string> = { 0: 'Q', 7: 'K', 4: 'KQ', 56: 'q', 63: 'k', 60: 'kq' };

/** Could a pawn have made this move? (On the last rank it would have had to promote.) */
function looksLikePawnMove(p: Position, m: VariantMove): boolean {
  const up = p.turn === 'w' ? 1 : -1;
  const files = Math.abs((m.to % 8) - (m.from % 8));
  const ranks = (Math.floor(m.to / 8) - Math.floor(m.from / 8)) * up;
  if (m.to < 8 || m.to > 55) return false;
  if (files === 1) return ranks === 1 && !!m.captured;
  const home = Math.floor(m.from / 8) === (p.turn === 'w' ? 1 : 6);
  return files === 0 && !m.captured && (ranks === 1 || (ranks === 2 && home));
}

/** Drop the disguise of any secret queen of `color` that gives check in a way no pawn could. */
function revealCheckers(board: Position['board'], color: Color): void {
  const king = board.findIndex((x) => x?.type === 'k' && x.color !== color);
  board.forEach((x, s) => {
    if (king < 0 || !x?.secret || x.color !== color) return;
    // Everything else only blocks the way.
    const alone = (type: string) => board.map((y, i) => (i === s ? { type, color } : y && { type: '-', color: y.color }));
    if (attacked(alone('q'), king, color) && !attacked(alone('p'), king, color)) board[s] = { type: 'q', color };
  });
}

/** Play a move, without letting the snails crawl after it. */
function movePiece(p: Position, m: VariantMove): Position {
  const board = p.board.slice();
  board[m.from] = null;
  board[m.to] = { type: m.promotion ?? m.piece, color: p.turn, ...(m.secret && looksLikePawnMove(p, m) && { secret: true }) };
  if (board.some((x) => x?.secret)) revealCheckers(board, p.turn);
  const pawnish = m.piece === 'p' || !!board[m.to]?.secret;
  const up = p.turn === 'w' ? 8 : -8;
  if (m.piece === 'p' && m.to === p.ep) board[m.to - up] = null;
  if (m.piece === 'k' && Math.abs(m.to - m.from) === 2) {
    const [rookFrom, rookTo] = m.to > m.from ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1];
    board[rookTo] = board[rookFrom];
    board[rookFrom] = null;
  }
  const lost = (CASTLING_SQUARES[m.from] ?? '') + (CASTLING_SQUARES[m.to] ?? '');
  return {
    ...p,
    destroyed: undefined,
    board,
    turn: other(p.turn),
    castling: [...p.castling].filter((c) => !lost.includes(c)).join(''),
    ep: pawnish && Math.abs(m.to - m.from) === 16 ? m.from + up : null,
    halfmove: m.piece === 'p' || m.captured ? 0 : p.halfmove + 1,
    fullmove: p.fullmove + (p.turn === 'b' ? 1 : 0),
  };
}

const crawlsAfter = (p: Position) => !!p.rules.snails && p.turn === 'b' && p.fullmove % SNAIL_EVERY === 0;

export function applyMove(p: Position, m: VariantMove): Position {
  const next = land(p, m);
  return crawlsAfter(p) && kingOf(next, 'w') >= 0 && kingOf(next, 'b') >= 0 ? crawl(next) : next;
}

/** Play a move with its explosion, if any, but before the snails crawl. */
function land(p: Position, m: VariantMove): Position {
  const next = movePiece(p, m);
  return p.rules.atomic && m.captured ? blast(next, m) : next;
}

/** Atomic: the capture `m` just played blows up, taking every neighbouring piece but pawns with it. */
function blast(next: Position, m: VariantMove): Position {
  const us = other(next.turn);
  const board = next.board.slice();
  const destroyed: Destroyed[] = [
    { type: m.captured!, color: next.turn, square: m.to, by: 'blast' },
    { type: m.piece, color: us, square: m.to, by: 'blast' },
  ];
  board[m.to] = null;
  let lost = '';
  board.forEach((x, square) => {
    if (!x || x.type === 'p' || x.type === 'l' || distance(square, m.to) > 1) return;
    destroyed.push({ type: x.type, color: x.color, square, by: 'blast' });
    board[square] = null;
    lost += CASTLING_SQUARES[square] ?? '';
  });
  return { ...next, board, destroyed, castling: [...next.castling].filter((c) => !lost.includes(c)).join('') };
}

const distance = (a: number, b: number) => Math.max(Math.abs((a % 8) - (b % 8)), Math.abs(Math.floor(a / 8) - Math.floor(b / 8)));

/** Where a snail on `from` crawls to reach `king`, going around the other snail (or waiting for it). */
export function snailStep(from: number, king: number, otherSnail: number): number {
  const file = Math.sign((king % 8) - (from % 8));
  const rank = Math.sign(Math.floor(king / 8) - Math.floor(from / 8));
  const straight = from + file + rank * 8;
  if (straight !== otherSnail) return straight;
  const closer = ALL.map(([df, dr]) => at((from % 8) + df, Math.floor(from / 8) + dr)).filter((s) => s >= 0 && s !== otherSnail && distance(s, king) < distance(from, king));
  return closer[0] ?? from;
}

const snailOf = (p: Position, color: Color) => p.board.findIndex((x) => x?.type === 'l' && x.color === color);

/** Each side's snail, and the square it would crawl to right now (White's goes first). */
export function snails(p: Position): { color: Color; square: number; next: number }[] {
  const squares = { w: snailOf(p, 'w'), b: snailOf(p, 'b') };
  return (['w', 'b'] as const).flatMap((color) => {
    const square = squares[color];
    const king = kingOf(p, other(color));
    if (square < 0) return [];
    const next = king < 0 ? square : snailStep(square, king, squares[other(color)]);
    squares[color] = next;
    return [{ color, square, next }];
  });
}

/** Both snails move a square toward the enemy king, crushing anything there, friend or foe. */
function crawl(p: Position): Position {
  const board = p.board.slice();
  const destroyed: Destroyed[] = [...(p.destroyed ?? [])];
  let lost = '';
  for (const { color, square, next } of snails(p)) {
    if (next === square) continue;
    const victim = board[next];
    if (victim) destroyed.push({ type: victim.type, color: victim.color, square: next, by: 'snail' });
    board[square] = null;
    board[next] = { type: 'l', color };
    lost += CASTLING_SQUARES[next] ?? '';
  }
  // En passant is off if a snail now sits on the pawn or the square behind it.
  const ep = p.ep !== null && !board[p.ep] && board[p.ep + (p.turn === 'w' ? -8 : 8)]?.type === 'p' ? p.ep : null;
  return { ...p, board, ep, destroyed, castling: [...p.castling].filter((c) => !lost.includes(c)).join(''), halfmove: destroyed.some((d) => d.by === 'snail') ? 0 : p.halfmove };
}

/** Full moves until the snails crawl, counting the current one. */
export const crawlsIn = (p: Position) => ((SNAIL_EVERY - (p.fullmove % SNAIL_EVERY)) % SNAIL_EVERY) + 1;

export function legalMoves(p: Position): VariantMove[] {
  if (p.rules.kingCapture) return kingOf(p, p.turn) < 0 ? [] : pseudoMoves(p);
  if ((p.rules.snails || p.rules.atomic) && (kingOf(p, 'w') < 0 || kingOf(p, 'b') < 0)) return [];
  return pseudoMoves(p).filter((m) => {
    const next = land(p, m);
    if (p.rules.atomic) {
      // Never blow up your own king; blowing up the other one beats any check.
      if (kingOf(next, p.turn) < 0) return false;
      if (kingOf(next, next.turn) < 0) return true;
    }
    // With snails about to crawl, the king must be safe both before and after they do.
    return !inCheck(next, p.turn) && !(crawlsAfter(p) && inCheck(applyMove(p, m), p.turn));
  });
}

function san(m: VariantMove, legal: VariantMove[], next: Position, mark: string): string {
  const suffix = mark + (inCheck(next) ? (legalMoves(next).length ? '+' : '#') : '');
  if (m.piece === 'k' && Math.abs(m.to - m.from) === 2) return (m.to > m.from ? 'O-O' : 'O-O-O') + suffix;
  const from = squareName(m.from);
  const to = squareName(m.to);
  if (m.piece === 'p' || next.board[m.to]?.secret) return (m.captured ? `${from[0]}x` : '') + to + (m.promotion ? `=${m.promotion.toUpperCase()}` : '') + suffix;
  const rivals = legal.filter((x) => x.piece === m.piece && x.to === m.to && x.from !== m.from && !x.secret).map((x) => squareName(x.from));
  const sameFile = rivals.some((r) => r[0] === from[0]);
  const sameRank = rivals.some((r) => r[1] === from[1]);
  const which = !rivals.length ? '' : !sameFile ? from[0] : !sameRank ? from[1] : from;
  return m.piece.toUpperCase() + which + (m.captured ? 'x' : '') + to + suffix;
}

/** Neither side can ever mate: bare kings, with frogs or with a single bishop or knight (but not both). */
function deadPosition(p: Position): boolean {
  const rest = p.board.flatMap((x) => (x && x.type !== 'k' && x.type !== 'l' ? [x.type] : []));
  if (p.rules.kingCapture) return !rest.length;
  return rest.every((t) => t === 'f') || (rest.length === 1 && 'bn'.includes(rest[0]));
}

/** Same position for repetition: pieces, turn, castling, and en passant only if it can be played. */
function positionKey(p: Position, legal: VariantMove[]): string {
  const ep = p.ep !== null && legal.some((m) => m.piece === 'p' && m.to === p.ep);
  return toFen({ ...p, ep: ep ? p.ep : null }).split(' ').slice(0, 4).join(' ') + (p.rules.snails ? ` ${p.fullmove % SNAIL_EVERY}` : '');
}

/**
 * The position after the piece that just moved (`next` = its move played)
 * explodes, or null if it can't: kings are safe, each side has a limit, and an
 * explosion never leaves its own king in check (that would be an illegal move).
 */
function explode(next: Position, m: VariantMove, lost: number): Position | null {
  if (m.piece === 'k' || lost >= ROULETTE.maxPerSide) return null;
  // Already blown up or crushed, or the game is over.
  const mover = next.board[m.to];
  if (mover?.color === next.turn || !mover || mover.type === 'l' || kingOf(next, 'w') < 0 || kingOf(next, 'b') < 0) return null;
  const board = next.board.slice();
  board[m.to] = null;
  const after = { ...next, board, ep: null, halfmove: 0 };
  return inCheck(after, other(next.turn)) ? null : after;
}

/** Pull the trigger on a legal move: returns it with a '*' if the piece explodes. */
export function pullTrigger(game: VariantGame, uci: string, rng: () => number): string {
  const m = game.legal.find((x) => moveUci(x) === uci);
  if (!m || !explode(applyMove(game.position, m), m, game.lost[game.position.turn])) return uci;
  return rng() < ROULETTE.chance ? uci + '*' : uci;
}

/** Where a meteor may hit after `next` was reached: never the back ranks or a king, nor so that the side that just moved is left in check. */
function strike(next: Position, square: number): Position | null {
  const victim = next.board[square];
  if (square < 8 || square > 55 || victim?.type === 'k' || victim?.type === 'l') return null;
  if (!victim) return next;
  const board = next.board.slice();
  board[square] = null;
  const ep = next.ep !== null && square === next.ep + (next.turn === 'w' ? -8 : 8) ? null : next.ep;
  const after: Position = { ...next, board, ep, halfmove: 0, destroyed: [...(next.destroyed ?? []), { type: victim.type, color: victim.color, square, by: 'meteor' }] };
  return inCheck(after, other(next.turn)) ? null : after;
}

/** Play a legal move and see whether a meteor falls after it: returns it with the square that's hit, if any. */
export function watchSky(game: VariantGame, played: string, rng: () => number): string {
  const m = game.legal.find((x) => moveUci(x) === played.replace('*', ''));
  if (!m) return played;
  // Moves by either side since the last meteor, this one included; any gap in the range is equally likely.
  const [min, max] = METEOR_GAP;
  const since = game.bangs.length - game.bangs.reduce((last, b, i) => (b.meteor ? i + 1 : last), 0) + 1;
  if (since < min || rng() >= 1 / Math.max(1, max - since + 1)) return played;
  let next = applyMove(game.position, m);
  if (played.endsWith('*')) next = explode(next, m, 0) ?? next;
  // Nothing falls once the game is over.
  if (!legalMoves(next).length) return played;
  const squares = next.board.map((_, s) => s).filter((s) => strike(next, s));
  if (!squares.length) return played;
  return `${played}@${squareName(squares[Math.min(squares.length - 1, Math.floor(rng() * squares.length))])}`;
}

export interface VariantGame {
  position: Position;
  plies: Ply[];
  legal: VariantMove[];
  result: PlayResult | null;
  /** Pieces each side has lost to explosions. */
  lost: Record<Color, number>;
  /** Set if the last move ended in a bang: the board just before it. */
  landed: Position | null;
  /** The game since the last explosion, for engines that don't know about them. */
  since: { fen: string; moves: string[] };
  /** For each ply, the square where a piece blew up and the one a meteor hit, if any. */
  bangs: { boom?: string; meteor?: string }[];
  /** For each ply, the pieces snails crushed or that a blast or meteor took. */
  destroyed: Destroyed[][];
}

/** Replay a game from its start. Throws on an illegal move. */
export function replayVariant(startFen: string, moves: string[], rules: Rules): VariantGame {
  let position = parseFen(startFen, rules);
  const lost = { w: 0, b: 0 };
  let landed: Position | null = null;
  const destroyed: Destroyed[][] = [];
  const bangs: VariantGame['bangs'] = [];
  let since: VariantGame['since'] = { fen: startFen, moves: [] };
  let legal = legalMoves(position);
  const seen = new Map<string, number>();
  let repeats = 0;
  const count = () => {
    const key = positionKey(position, legal);
    repeats = (seen.get(key) ?? 0) + 1;
    seen.set(key, repeats);
  };
  count();
  const plies = moves.map((played, index): Ply => {
    const exploded = played.includes('*');
    const [uci, meteor] = played.replace('*', '').split('@');
    const m = legal.find((x) => moveUci(x) === uci);
    if (!m) throw new Error(`Illegal move ${uci}`);
    let next = applyMove(position, m);
    landed = null;
    since.moves.push(uci);
    // With a secret queen about, engines get each position on its own (in disguise).
    // Snail positions stand alone too: the clock is in the FEN, and a snail's advance rules out repeats.
    if (rules.snails || position.board.some((x) => x?.secret)) since = { fen: toFen(next), moves: [] };
    if (exploded) {
      const after = explode(next, m, lost[position.turn]);
      if (!after) throw new Error(`${uci} can't explode`);
      lost[position.turn]++;
      next = after;
      since = { fen: toFen(next), moves: [] };
    }
    if (meteor) {
      const after = strike(next, squareIndex(meteor));
      if (!after) throw new Error(`A meteor can't hit ${meteor}`);
      next = after;
      since = { fen: toFen(next), moves: [] };
    }
    const boom = exploded || (rules.atomic && m.captured) ? squareName(m.to) : undefined;
    if (boom || meteor) landed = movePiece(position, m);
    destroyed.push(next.destroyed ?? []);
    bangs.push({ boom, meteor });
    const mark = (boom ? '💥' : '') + (next.destroyed?.some((d) => d.by === 'snail') ? '🐌' : '') + (meteor ? '☄️' : '');
    const ply: Ply = {
      index,
      moveNumber: position.fullmove,
      color: position.turn,
      san: san(m, legal, next, mark),
      uci,
      from: squareName(m.from),
      to: squareName(m.to),
      piece: next.board[m.to]?.secret ? 'p' : m.piece,
      captured: m.captured,
      promotion: m.promotion,
      fenBefore: toFen(position),
      fenAfter: toFen(next),
    };
    position = next;
    legal = legalMoves(position);
    count();
    return ply;
  });

  let result: PlayResult | null = null;
  if (rules.kingCapture && kingOf(position, position.turn) < 0) {
    const winner = other(position.turn);
    result = { result: winner === 'w' ? '1-0' : '0-1', winner, reason: 'king-capture' };
  } else if ((rules.snails || rules.atomic) && (kingOf(position, 'w') < 0 || kingOf(position, 'b') < 0)) {
    const winner = kingOf(position, 'w') >= 0 ? 'w' : kingOf(position, 'b') >= 0 ? 'b' : null;
    result = { result: winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2', winner, reason: destroyed[destroyed.length - 1]?.some((d) => d.type === 'k' && d.by === 'blast') ? 'explosion' : 'snail' };
  } else if (!legal.length && inCheck(position)) {
    const winner = other(position.turn);
    result = { result: winner === 'w' ? '1-0' : '0-1', winner, reason: 'checkmate' };
  } else {
    const reason = !legal.length ? 'stalemate' : deadPosition(position) ? 'insufficient' : repeats >= 3 ? 'repetition' : position.halfmove >= 100 ? 'fifty-move' : null;
    if (reason) result = { result: '1/2-1/2', winner: null, reason };
  }
  return { position, plies, legal, result, lost, landed, since, destroyed, bangs };
}

/** A normal starting position in which one random pawn per side is secretly a queen. */
export function secretQueenStart(rng: () => number): string {
  const row = (pawn: string, queen: string) => {
    const file = Math.min(7, Math.floor(rng() * 8));
    return pawn.repeat(file) + queen + pawn.repeat(7 - file);
  };
  return `rnbqkbnr/${row('p', 's')}/8/8/8/8/${row('P', 'S')}/RNBQKBNR w KQkq - 0 1`;
}

/** A FEN with its secret queens shown as pawns, except those of `knownTo`, who can tell by how it moves. */
export function disguise(fen: string, knownTo?: Color): string {
  return fen.replace(/^\S+/, (rows) => rows.replace(/s/g, knownTo === 'b' ? 'q' : 'p').replace(/S/g, knownTo === 'w' ? 'Q' : 'P'));
}
