import { Chess } from 'chess.js';
import { CLASSIFICATION, type ClassificationConfig } from '../config/classification';
import { captureGain, sacrificeSize, uciToMove } from './material';
import type { PositionEval } from './types';
import { winPercent } from './winprob';

/** The position with the same side to move again (a "null move"), or null if that is not a legal position. */
function passTurn(fen: string): string | null {
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  try {
    return new Chess(f.join(' ')).fen();
  } catch {
    return null;
  }
}

/**
 * The move creates a new tactical threat: if the opponent passed, the mover
 * could mate in one, or win at least `minThreatGain` points that they could
 * not win before the move. A move that gives check is judged by the
 * sacrifice test instead.
 */
export function createsThreat(fenBefore: string, uci: string, cfg: ClassificationConfig = CLASSIFICATION): boolean {
  const chess = new Chess(fenBefore);
  try {
    chess.move(uciToMove(uci));
  } catch {
    return false;
  }
  if (chess.inCheck() || chess.isGameOver()) return false;
  const again = passTurn(chess.fen());
  if (!again) return false;
  const next = new Chess(again);
  if (next.moves().some((san) => san.endsWith('#'))) return true;
  const gain = captureGain(again);
  return gain >= cfg.tricky.minThreatGain && gain > captureGain(fenBefore);
}

/** A sacrifice or a new threat: the kind of move that sets a trap. */
export function setsProblem(fenBefore: string, uci: string, cfg: ClassificationConfig = CLASSIFICATION): boolean {
  return sacrificeSize(fenBefore, uci) >= cfg.brilliant.minSacrifice || createsThreat(fenBefore, uci, cfg);
}

/**
 * Tricky: the played move sets a problem, the opponent has only one good
 * answer (their best reply beats their second-best clearly), and the engine's
 * best move is not itself the same kind of trick. `after` is the search of the
 * position after the move (opponent to move, MultiPV 2).
 */
export function isTricky(
  fenBefore: string,
  uci: string,
  bestUci: string,
  after: PositionEval,
  cfg: ClassificationConfig = CLASSIFICATION,
): boolean {
  const [best, second] = after.lines;
  if (!best || !second) return false;
  const gap = (winPercent(best.score) - winPercent(second.score)) / 100;
  if (gap < cfg.tricky.minDefenseGap - 1e-9) return false;
  // A plain trade is not a trick: a capture whose only good answer is to recapture.
  const isCapture = !!new Chess(fenBefore).get(uci.slice(2, 4) as never);
  if (isCapture && best.move.slice(2, 4) === uci.slice(2, 4)) return false;
  if (!setsProblem(fenBefore, uci, cfg)) return false;
  return !setsProblem(fenBefore, bestUci, cfg);
}
