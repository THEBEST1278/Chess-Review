import { Chess } from 'chess.js';
import type { BotLevel } from '../config/play';
import { legalUcis, replay } from './explore';
import { uciToMove } from './material';
import type { Color } from './types';

const START_FEN = new Chess().fen();

/**
 * Add the user's move to the game only if it is their turn and the move is
 * legal in the actual position; otherwise return the same array untouched.
 * The board can briefly lag the game (e.g. a take-back while the promotion
 * picker is open), so moves coming from it are never trusted blindly.
 */
export function appendUserMove(moves: string[], uci: string, userColor: Color, startFen: string = START_FEN): string[] {
  let chess: Chess;
  try {
    chess = replay(startFen, moves);
  } catch {
    return moves;
  }
  if (chess.turn() !== userColor || chess.isGameOver()) return moves;
  return legalUcis(chess.fen()).includes(uci) ? [...moves, uci] : moves;
}

export type ResultReason = 'checkmate' | 'stalemate' | 'repetition' | 'insufficient' | 'fifty-move' | 'resignation' | 'agreement' | 'king-capture' | 'snail' | 'explosion' | 'timeout';

export interface PlayResult {
  result: '1-0' | '0-1' | '1/2-1/2';
  winner: Color | null;
  reason: ResultReason;
}

/** The game's result if it is over by rule, otherwise null. */
export function detectResult(chess: Chess): PlayResult | null {
  if (chess.isCheckmate()) {
    const winner: Color = chess.turn() === 'w' ? 'b' : 'w';
    return { result: winner === 'w' ? '1-0' : '0-1', winner, reason: 'checkmate' };
  }
  const draw = (reason: ResultReason): PlayResult => ({ result: '1/2-1/2', winner: null, reason });
  if (chess.isStalemate()) return draw('stalemate');
  if (chess.isInsufficientMaterial()) return draw('insufficient');
  if (chess.isThreefoldRepetition()) return draw('repetition');
  if (chess.isDrawByFiftyMoves()) return draw('fifty-move');
  return null;
}

export function resignation(userColor: Color): PlayResult {
  const winner: Color = userColor === 'w' ? 'b' : 'w';
  return { result: winner === 'w' ? '1-0' : '0-1', winner, reason: 'resignation' };
}

export function agreedDraw(): PlayResult {
  return { result: '1/2-1/2', winner: null, reason: 'agreement' };
}

const DRAW_TEXT: Record<string, string> = {
  agreement: 'Draw by agreement',
  stalemate: 'Draw by stalemate',
  repetition: 'Draw by repetition',
  insufficient: 'Draw by insufficient material',
  'fifty-move': 'Draw by the fifty-move rule',
  timeout: 'Out of time, but not enough pieces left to win',
};

/** "You won by checkmate", "Stockfish won by checkmate", "You resigned", "Draw by stalemate". */
export function describeResult(r: PlayResult, userColor: Color, bot = 'Stockfish'): string {
  if (r.reason === 'resignation') return 'You resigned';
  if (r.reason === 'snail') return r.winner === null ? 'The snails caught both kings' : `The snail caught ${r.winner === userColor ? `${bot}’s` : 'your'} king`;
  if (r.winner === null) return DRAW_TEXT[r.reason] ?? 'Draw';
  if (r.reason === 'timeout') return `${r.winner === userColor ? bot : 'You'} ran out of time`;
  return `${r.winner === userColor ? 'You' : bot} won by ${r.reason === 'king-capture' ? 'capturing the king' : r.reason === 'explosion' ? 'blowing up the king' : r.reason}`;
}

/** The same for two named players: "Ana won by checkmate", "Ben resigned", "Draw by agreement". */
export function describeFriendResult(r: PlayResult, names: Record<Color, string>): string {
  if (r.reason === 'snail') return r.winner === null ? 'The snails caught both kings' : `The snail caught ${names[r.winner === 'w' ? 'b' : 'w']}’s king`;
  if (r.winner === null) return DRAW_TEXT[r.reason] ?? 'Draw';
  if (r.reason === 'resignation') return `${names[r.winner === 'w' ? 'b' : 'w']} resigned`;
  if (r.reason === 'timeout') return `${names[r.winner === 'w' ? 'b' : 'w']} ran out of time`;
  return `${names[r.winner]} won by ${r.reason === 'explosion' ? 'blowing up the king' : r.reason}`;
}

export function botName(level: BotLevel): string {
  return `Stockfish (Level ${level.level} · ${level.name})`;
}

/** PGN of a finished (or abandoned) game against the bot, ready for review. */
export function buildPlayPgn(opts: { moves: string[]; userColor: Color; level: BotLevel; persona?: string; result: PlayResult | null; date?: Date }): string {
  const bot = opts.persona ? `${opts.persona} (Stockfish)` : botName(opts.level);
  return pgnOf(opts.moves, opts.date, {
    Event: 'Ply vs Stockfish',
    White: opts.userColor === 'w' ? 'You' : bot,
    Black: opts.userColor === 'b' ? 'You' : bot,
    Result: opts.result?.result ?? '*',
    ...(opts.result && { Termination: describeResult(opts.result, opts.userColor, opts.persona) }),
  });
}

/** PGN of a two-player game on one device. */
export function buildFriendPgn(opts: { moves: string[]; names: Record<Color, string>; result: PlayResult | null; date?: Date }): string {
  // Names are typed by hand; these characters would break a PGN header.
  const clean = (s: string) => s.replace(/["\\\[\]]/g, '');
  const names = { w: clean(opts.names.w), b: clean(opts.names.b) };
  return pgnOf(opts.moves, opts.date, {
    Event: 'Ply in person',
    White: names.w,
    Black: names.b,
    Result: opts.result?.result ?? '*',
    ...(opts.result && { Termination: describeFriendResult(opts.result, names) }),
  });
}

function pgnOf(moves: string[], date: Date = new Date(), headers: Record<string, string>): string {
  const chess = new Chess();
  for (const uci of moves) chess.move(uciToMove(uci));
  const pad = (n: number) => String(n).padStart(2, '0');
  chess.setHeader('Site', 'Ply');
  chess.setHeader('Date', `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`);
  for (const [k, v] of Object.entries(headers)) chess.setHeader(k, v);
  return chess.pgn();
}
