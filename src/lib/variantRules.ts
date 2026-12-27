/**
 * Rules for chess with frogs ('f'), which chess.js can't play: a frog moves to
 * any empty square and never captures (so it attacks nothing). All other
 * pieces are normal. Checked against the engine's move generator in
 * tests/variants.test.ts.
 */
import type { PlayResult } from './play';
import type { Ply } from './pgn';
import type { Color } from './types';

type Piece = { type: string; color: Color };

export interface Position {
  /** 64 squares, a1 = 0, h8 = 63. */
  board: (Piece | null)[];
  turn: Color;
  /** Subset of "KQkq". */
  castling: string;
  ep: number | null;
  halfmove: number;
  fullmove: number;
}

export interface VariantMove {
  from: number;
  to: number;
  piece: string;
  captured?: string;
  promotion?: string;
}

const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ALL = [...ORTHOGONAL, ...DIAGONAL];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
const RAYS: Record<string, number[][]> = { r: ORTHOGONAL, b: DIAGONAL, q: ALL };
const STEPS: Record<string, number[][]> = { n: KNIGHT, k: ALL };
const PROMOTIONS = ['q', 'f', 'r', 'b'];

const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const at = (file: number, rank: number) => (file < 0 || file > 7 || rank < 0 || rank > 7 ? -1 : rank * 8 + file);
export const squareName = (s: number) => 'abcdefgh'[s % 8] + (Math.floor(s / 8) + 1);
const squareIndex = (name: string) => at(name.charCodeAt(0) - 97, Number(name[1]) - 1);
export const moveUci = (m: VariantMove) => squareName(m.from) + squareName(m.to) + (m.promotion ?? '');

export function parseFen(fen: string): Position {
  const [placement, turn, castling, ep, half, full] = fen.split(' ');
  const board: (Piece | null)[] = Array(64).fill(null);
  placement.split('/').forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else board[at(file++, 7 - i)] = { type: ch.toLowerCase(), color: ch === ch.toLowerCase() ? 'b' : 'w' };
    }
  });
  return {
    board,
    turn: turn === 'b' ? 'b' : 'w',
    castling: !castling || castling === '-' ? '' : castling,
    ep: !ep || ep === '-' ? null : squareIndex(ep),
    halfmove: Number(half) || 0,
    fullmove: Number(full) || 1,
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
      row += (empty || '') + (x.color === 'w' ? x.type.toUpperCase() : x.type);
      empty = 0;
    }
    rows.push(row + (empty || ''));
  }
  return `${rows.join('/')} ${p.turn} ${p.castling || '-'} ${p.ep === null ? '-' : squareName(p.ep)} ${p.halfmove} ${p.fullmove}`;
}

function attacked(board: Position['board'], square: number, by: Color): boolean {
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

export function inCheck(p: Position, color: Color = p.turn): boolean {
  const king = p.board.findIndex((x) => x?.type === 'k' && x.color === color);
  return king >= 0 && attacked(p.board, king, other(color));
}

function pseudoMoves(p: Position): VariantMove[] {
  const moves: VariantMove[] = [];
  const us = p.turn;
  p.board.forEach((x, from) => {
    if (!x || x.color !== us) return;
    const file = from % 8;
    const rank = Math.floor(from / 8);
    const add = (to: number) => moves.push({ from, to, piece: x.type, captured: p.board[to]?.type });
    if (x.type === 'f') {
      p.board.forEach((target, to) => !target && add(to));
    } else if (x.type === 'p') {
      const up = us === 'w' ? 1 : -1;
      const pawn = (to: number, captured?: string) => {
        if (to < 8 || to > 55) for (const promotion of PROMOTIONS) moves.push({ from, to, piece: 'p', captured, promotion });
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
        else if (to === p.ep) pawn(to, 'p');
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
  const them = other(us);
  const empty = (...files: number[]) => files.every((f) => !p.board[home + f]);
  const safe = (...files: number[]) => files.every((f) => !attacked(p.board, home + f, them));
  const right = (side: string) => p.castling.includes(us === 'w' ? side.toUpperCase() : side);
  if (right('k') && empty(5, 6) && safe(4, 5, 6)) moves.push({ from: home + 4, to: home + 6, piece: 'k' });
  if (right('q') && empty(1, 2, 3) && safe(4, 3, 2)) moves.push({ from: home + 4, to: home + 2, piece: 'k' });
  return moves;
}

/** Corner and king squares whose first move or capture ends a castling right. */
const CASTLING_SQUARES: Record<number, string> = { 0: 'Q', 7: 'K', 4: 'KQ', 56: 'q', 63: 'k', 60: 'kq' };

export function applyMove(p: Position, m: VariantMove): Position {
  const board = p.board.slice();
  board[m.from] = null;
  board[m.to] = { type: m.promotion ?? m.piece, color: p.turn };
  const up = p.turn === 'w' ? 8 : -8;
  if (m.piece === 'p' && m.to === p.ep) board[m.to - up] = null;
  if (m.piece === 'k' && Math.abs(m.to - m.from) === 2) {
    const [rookFrom, rookTo] = m.to > m.from ? [m.to + 1, m.to - 1] : [m.to - 2, m.to + 1];
    board[rookTo] = board[rookFrom];
    board[rookFrom] = null;
  }
  const lost = (CASTLING_SQUARES[m.from] ?? '') + (CASTLING_SQUARES[m.to] ?? '');
  return {
    board,
    turn: other(p.turn),
    castling: [...p.castling].filter((c) => !lost.includes(c)).join(''),
    ep: m.piece === 'p' && Math.abs(m.to - m.from) === 16 ? m.from + up : null,
    halfmove: m.piece === 'p' || m.captured ? 0 : p.halfmove + 1,
    fullmove: p.fullmove + (p.turn === 'b' ? 1 : 0),
  };
}

export function legalMoves(p: Position): VariantMove[] {
  return pseudoMoves(p).filter((m) => !inCheck(applyMove(p, m), p.turn));
}

function san(m: VariantMove, legal: VariantMove[], next: Position): string {
  const suffix = inCheck(next) ? (legalMoves(next).length ? '+' : '#') : '';
  if (m.piece === 'k' && Math.abs(m.to - m.from) === 2) return (m.to > m.from ? 'O-O' : 'O-O-O') + suffix;
  const from = squareName(m.from);
  const to = squareName(m.to);
  if (m.piece === 'p') return (m.captured ? `${from[0]}x` : '') + to + (m.promotion ? `=${m.promotion.toUpperCase()}` : '') + suffix;
  const rivals = legal.filter((x) => x.piece === m.piece && x.to === m.to && x.from !== m.from).map((x) => squareName(x.from));
  const sameFile = rivals.some((r) => r[0] === from[0]);
  const sameRank = rivals.some((r) => r[1] === from[1]);
  const which = !rivals.length ? '' : !sameFile ? from[0] : !sameRank ? from[1] : from;
  return m.piece.toUpperCase() + which + (m.captured ? 'x' : '') + to + suffix;
}

/** Neither side can ever mate: bare kings, with frogs or with a single bishop (but not both). */
function deadPosition(p: Position): boolean {
  const rest = p.board.flatMap((x) => (x && x.type !== 'k' ? [x.type] : []));
  return rest.every((t) => t === 'f') || (rest.length === 1 && rest[0] === 'b');
}

/** Same position for repetition: pieces, turn, castling, and en passant only if it can be played. */
function positionKey(p: Position, legal: VariantMove[]): string {
  const ep = p.ep !== null && legal.some((m) => m.piece === 'p' && m.to === p.ep);
  return toFen({ ...p, ep: ep ? p.ep : null }).split(' ').slice(0, 4).join(' ');
}

export interface VariantGame {
  position: Position;
  plies: Ply[];
  legal: VariantMove[];
  result: PlayResult | null;
}

/** Replay a game from its start. Throws on an illegal move. */
export function replayVariant(startFen: string, moves: string[]): VariantGame {
  let position = parseFen(startFen);
  let legal = legalMoves(position);
  const seen = new Map<string, number>();
  let repeats = 0;
  const count = () => {
    const key = positionKey(position, legal);
    repeats = (seen.get(key) ?? 0) + 1;
    seen.set(key, repeats);
  };
  count();
  const plies = moves.map((uci, index): Ply => {
    const m = legal.find((x) => moveUci(x) === uci);
    if (!m) throw new Error(`Illegal move ${uci}`);
    const next = applyMove(position, m);
    const ply: Ply = {
      index,
      moveNumber: position.fullmove,
      color: position.turn,
      san: san(m, legal, next),
      uci,
      from: squareName(m.from),
      to: squareName(m.to),
      piece: m.piece,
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
  if (!legal.length && inCheck(position)) {
    const winner = other(position.turn);
    result = { result: winner === 'w' ? '1-0' : '0-1', winner, reason: 'checkmate' };
  } else {
    const reason = !legal.length ? 'stalemate' : deadPosition(position) ? 'insufficient' : repeats >= 3 ? 'repetition' : position.halfmove >= 100 ? 'fifty-move' : null;
    if (reason) result = { result: '1/2-1/2', winner: null, reason };
  }
  return { position, plies, legal, result };
}
