/**
 * Helps Stockfish play Snail Chess. The engine moves the snails in its search,
 * but a slow hunt is easily beyond its horizon (four crawls are 24 plies), so
 * this scores how much room each king has left to run.
 */
import type { Color, EngineLine } from './types';
import { SNAIL_EVERY } from '../config/variants';
import { applyMove, attacked, crawlsIn, kingOf, legalMoves, moveUci, snails, snailStep, type Position } from './variantRules';

/** A king that the next crawl is certain to catch. */
const CAUGHT = 100_000;
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

/** Moves `color` still gets before the next crawl. */
const movesLeft = (p: Position, color: Color) => crawlsIn(p) - (color === 'w' && p.turn === 'b' ? 1 : 0);

/** How many crawls ahead to look: from the start, a snail needs four to reach a king that stays home. */
const HORIZON = 4;
const NEIGHBOURS = Array.from({ length: 64 }, (_, a) =>
  Array.from({ length: 64 }, (_, b) => b).filter((b) => Math.max(Math.abs((a % 8) - (b % 8)), Math.abs(Math.floor(a / 8) - Math.floor(b / 8))) === 1),
);

/**
 * How many squares `me`'s king could be alive on after each of the next few
 * crawls, by walking there on its own with everything else standing still.
 * Stops at the first 0.
 */
export function refuges(p: Position, me: Color): number[] {
  const both = snails(p);
  const hunter = both.find((s) => s.color !== me);
  const friend = both.find((s) => s.color === me);
  const friendNext = friend ? friend.next : -1;
  const king = kingOf(p, me);
  if (king < 0) return [0];
  if (!hunter) return Array(HORIZON).fill(64);
  const board = p.board.map((x, s) => (s === king ? null : x));
  const open = board.map((x, s) => (!x || (x.color !== me && x.type !== 'l')) && !attacked(board, s, other(me)));
  /** Squares the king can be on, and for each where the hunter then is. */
  let alive = new Map([[king, new Set([hunter.square])]]);
  const counts: number[] = [];
  for (let crawl = 0; crawl < HORIZON; crawl++) {
    const steps = crawl === 0 ? movesLeft(p, me) : SNAIL_EVERY;
    const next: typeof alive = new Map();
    for (const [start, hunters] of alive) {
      for (const at of hunters) {
        const reach = new Set([start]);
        let edge = [start];
        for (let i = 0; i < steps; i++) {
          edge = edge.flatMap((s) => NEIGHBOURS[s]).filter((d) => open[d] && d !== at && !reach.has(d) && reach.add(d));
        }
        for (const end of reach) {
          const to = snailStep(at, end, friendNext);
          if (to === end || (crawl === 0 && friendNext === end)) continue;
          next.set(end, (next.get(end) ?? new Set()).add(to));
        }
      }
    }
    counts.push(next.size);
    if (!next.size) break;
    alive = next;
  }
  return counts;
}

/** Danger to a king, in centipawns, by how soon it runs out of squares and how few it has. */
const TRAPPED = [700, 350, 170, 90];
const CRAMPED = [200, 120, 70, 40];
function danger(counts: number[]): number {
  return counts.reduce((sum, n, i) => sum + (n ? CRAMPED[i] / n : TRAPPED[i]), 0);
}

/** What the snails are about to do to `me` (negative) or to the other side (positive), in centipawns. */
export function snailThreat(p: Position, me: Color): number {
  let total = 0;
  for (const c of p.destroyed ?? []) total += (c.color === me ? -1 : 1) * (c.type === 'k' ? CAUGHT : 0);
  if (kingOf(p, 'w') < 0 || kingOf(p, 'b') < 0) return total;
  for (const color of ['w', 'b'] as const) {
    const sign = color === me ? -1 : 1;
    const out = movesLeft(p, color) === 0;
    const counts = refuges(p, color);
    // The other side can still do something about it, so its trouble counts for less.
    total += sign * (out && !counts[0] ? CAUGHT : danger(counts) * (color === me ? 1 : 0.4));
  }
  return total;
}

export interface SnailPlan {
  /** Moves worth playing: a sure catch if there is one, else all that don't lose the king. */
  moves: string[];
  /** Adds the snails' plans to the engine's scores, best move first. */
  rescore(lines: EngineLine[]): EngineLine[];
}

export function snailPlan(p: Position): SnailPlan {
  const threat = new Map(legalMoves(p).map((m) => [moveUci(m), snailThreat(applyMove(p, m), p.turn)]));
  const all = [...threat.keys()];
  const winning = all.filter((m) => threat.get(m)! > CAUGHT / 2);
  const safe = all.filter((m) => threat.get(m)! > -CAUGHT / 2);
  const worth = (l: EngineLine) => (l.score.type === 'cp' ? l.score.value : l.score.value > 0 ? 50_000 - l.score.value : -50_000 - l.score.value);
  return {
    moves: winning.length ? winning : safe.length ? safe : all,
    rescore: (lines) =>
      lines
        .map((l): EngineLine => (l.score.type === 'cp' ? { ...l, score: { type: 'cp', value: Math.round(l.score.value + (threat.get(l.move) ?? 0)) } } : l))
        .sort((a, b) => worth(b) - worth(a)),
  };
}

/** Depth of the first look at every move, before the best few are searched properly. */
const SCOUT_DEPTH = 6;
/** How many moves get the proper search. */
const SHORTLIST = 6;

export interface SnailSearch {
  depth: number;
  multiPv: number;
  only: string[];
}

/**
 * Search in two rounds: every move briefly, so that quiet ones that save the
 * king from the snail get noticed, then the most promising to full depth.
 * Null if a search was cancelled.
 */
export async function searchWithSnails(p: Position, depth: number, multiPv: number, search: (s: SnailSearch) => Promise<EngineLine[] | null>): Promise<EngineLine[] | null> {
  const plan = snailPlan(p);
  const first = await search({ depth: Math.min(depth, SCOUT_DEPTH), multiPv: plan.moves.length, only: plan.moves });
  if (!first) return null;
  const best = plan.rescore(first);
  if (depth <= SCOUT_DEPTH) return best.slice(0, multiPv);
  const only = best.slice(0, SHORTLIST).map((l) => l.move);
  const second = await search({ depth, multiPv: only.length, only });
  return second && plan.rescore(second).slice(0, multiPv);
}
