import { HOLD_MOVES, type Endgame } from '../config/endgames';
import type { PlayResult } from './play';
import type { Score } from './types';
import { scoreToCp } from './winprob';

/** How the practice stands: null while it is still going. */
export function endgameOutcome(e: Endgame, result: PlayResult | null, yourMoves: number, slipped: boolean): 'done' | 'failed' | null {
  if (result) return result.winner === e.color || (e.goal === 'draw' && result.winner === null) ? 'done' : 'failed';
  return e.goal === 'draw' && !slipped && yourMoves >= HOLD_MOVES ? 'done' : null;
}

/** Has the goal slipped away? `score` is Stockfish's, from its own side, with Stockfish to move. */
export function hasSlipped(e: Endgame, score: Score): boolean {
  const yours = -scoreToCp(score);
  return e.goal === 'win' ? yours < 50 : yours < -400;
}
