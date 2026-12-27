/**
 * Fog of War: what each side can see, and what Stockfish may assume about the
 * rest. The engine needs a full board, so it is given a guess built only from
 * what its own side has seen; it never gets the real position.
 */
import type { Ply } from './pgn';
import type { Color } from './types';
import { parseFen, pseudoMoves, squareIndex, type Position, type Rules } from './variantRules';

const START_COUNTS: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };
/** A piece that captured something in the fog: there, but of unknown type. */
const UNKNOWN = '?';

/** Squares `color` sees: its own, all it can move to, and what its pawns attack. */
export function visibleSquares(p: Position, color: Color): Set<number> {
  const seen = new Set<number>();
  const up = color === 'w' ? 8 : -8;
  p.board.forEach((x, s) => {
    if (x?.color !== color) return;
    seen.add(s);
    if (x.type !== 'p') return;
    if (s % 8 > 0) seen.add(s + up - 1);
    if (s % 8 < 7) seen.add(s + up + 1);
  });
  for (const m of pseudoMoves({ ...p, turn: color })) {
    seen.add(m.to);
    // A pawn that can be taken en passant is seen too.
    if (m.piece === 'p' && m.to === p.ep) seen.add(m.to - up);
  }
  return seen;
}

/** The position as `color` sees it: enemy pieces in the fog are taken off. */
export function foggedView(p: Position, color: Color): { position: Position; hidden: Set<number> } {
  const seen = visibleSquares(p, color);
  const hidden = new Set(p.board.map((_, s) => s).filter((s) => !seen.has(s)));
  return { position: { ...p, board: p.board.map((x, s) => (hidden.has(s) ? null : x)) }, hidden };
}

/** What the move list shows `viewer`: "?" for an enemy move into the fog, "?xe4" if it took something. */
export function foggedSan(ply: Ply, viewer: Color, rules: Rules): string {
  if (ply.color === viewer) return ply.san;
  if (!visibleSquares(parseFen(ply.fenAfter, rules), viewer).has(squareIndex(ply.to))) return ply.captured ? `?x${ply.to}` : '?';
  if (ply.san.startsWith('O-O')) return ply.san;
  // Without the "from" hints of normal notation, which could give away a hidden piece.
  return (ply.piece === 'p' ? '' : ply.piece.toUpperCase()) + (ply.captured ? 'x' : '') + ply.to + (ply.promotion ? `=${ply.promotion.toUpperCase()}` : '');
}

/** One full board that fits everything `me` has seen in the game so far. */
export function guessPosition(startFen: string, plies: Ply[], me: Color, rules: Rules, rng: () => number): Position {
  const enemy: Color = me === 'w' ? 'b' : 'w';
  const start = parseFen(startFen, rules);
  const left = { ...START_COUNTS };
  // Where each enemy piece was last seen, oldest first. Everyone knows the starting position.
  const memory = new Map<number, string>();
  let lastKing = -1;
  const remember = (s: number, type: string) => {
    memory.delete(s);
    memory.set(s, type);
    if (type === 'k') lastKing = s;
  };
  start.board.forEach((x, s) => x?.color === enemy && remember(s, x.type));

  let p = start;
  let seen = visibleSquares(p, me);
  for (const ply of plies) {
    p = parseFen(ply.fenAfter, rules);
    seen = visibleSquares(p, me);
    if (ply.captured && ply.color === me) left[ply.captured]--;
    if (ply.captured && ply.color === enemy) remember(squareIndex(ply.to), UNKNOWN);
    for (const s of seen) {
      const x = p.board[s];
      if (x?.color === enemy) remember(s, x.type);
      else memory.delete(s);
    }
  }

  const board = p.board.map((x, s) => (seen.has(s) ? x : null));
  for (const x of board) if (x?.color === enemy) left[x.type]--;
  // More of a type than the game started with means pawns have promoted.
  for (const t of 'nbrq') {
    if (left[t] >= 0) continue;
    left.p += left[t];
    left[t] = 0;
  }
  left.p = Math.max(0, left.p);

  const free = (s: number) => !seen.has(s) && !board[s];
  const canStand = (type: string, s: number) => type !== 'p' || (s > 7 && s < 56);
  const pick = <T>(list: T[]): T | undefined => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
  const place = (s: number, type: string) => {
    board[s] = { type, color: enemy };
    left[type]--;
  };
  const anyLeft = (s: number) => pick(Object.keys(left).flatMap((t) => (t !== 'k' && canStand(t, s) ? Array<string>(Math.max(0, left[t])).fill(t) : [])));

  const recent = [...memory].reverse();
  for (const [s, type] of recent) if (type === UNKNOWN && free(s)) place(s, anyLeft(s) ?? 'q');
  for (const [s, type] of recent) if (type !== UNKNOWN && free(s) && left[type] > 0) place(s, type);

  // A pawn of ours that can't step forward shows that something stands there.
  const up = me === 'w' ? 8 : -8;
  board.slice().forEach((x, s) => {
    if (x?.type !== 'p' || x.color !== me) return;
    const home = Math.floor(s / 8) === (me === 'w' ? 1 : 6);
    for (const t of home && !p.board[s + up] ? [s + up, s + 2 * up] : [s + up]) {
      if (p.board[t] && free(t)) place(t, left.p > 0 && canStand('p', t) ? 'p' : (anyLeft(t) ?? 'n'));
    }
  });

  // Empty squares our pawns can step to are visible, so whatever is left goes anywhere in the fog.
  const spots = (type: string) => board.map((_, s) => s).filter((s) => free(s) && canStand(type, s));
  if (left.k > 0) {
    const near = spots('k').filter((s) => lastKing >= 0 && Math.abs((s % 8) - (lastKing % 8)) <= 2 && Math.abs(Math.floor(s / 8) - Math.floor(lastKing / 8)) <= 2);
    const s = pick(near.length ? near : spots('k'));
    if (s !== undefined) place(s, 'k');
  }
  for (const type of 'qrbnp') {
    while (left[type] > 0) {
      const s = pick(spots(type));
      if (s === undefined) break;
      place(s, type);
    }
  }

  // No king placed (no fog left to hide it) can't happen in a live game.
  return {
    ...p,
    board,
    castling: [...p.castling].filter((c) => (c === c.toUpperCase()) === (me === 'w')).join(''),
    ep: p.ep !== null && seen.has(p.ep - up) ? p.ep : null,
    halfmove: 0,
  };
}

/** The most common of several picks; the earliest wins a tie. */
export function vote(moves: string[]): string {
  const count = (m: string) => moves.filter((x) => x === m).length;
  return moves.reduce((best, m) => (count(m) > count(best) ? m : best));
}
