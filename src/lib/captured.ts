/** Captured pieces and who is ahead, for the counters at the ends of the board. */
import type { Color } from './types';

/** Points per piece, as everybody counts them. Frogs can't capture; a wildebeest is a knight and then some. Kings and snails don't count. */
export const POINTS: Record<string, number> = { p: 1, f: 2, n: 3, b: 3, w: 5, r: 5, q: 9 };
/** The order they are shown in, cheapest first. */
const ORDER = Object.keys(POINTS);

export interface Material {
  /** Pieces each side has taken from the other (or that blew up), cheapest first, as letters. */
  taken: Record<Color, string[]>;
  /** Points White is ahead; negative when Black is. */
  lead: number;
}

type Counts = Record<Color, Record<string, number>>;

function countPieces(fen: string): Counts {
  const counts: Counts = { w: {}, b: {} };
  for (const ch of fen.split(' ')[0]) {
    if (!/[a-z]/i.test(ch)) continue;
    // A secret queen counts as the pawn it looks like.
    const type = ch.toLowerCase() === 's' ? 'p' : ch.toLowerCase();
    const side = counts[ch === ch.toLowerCase() ? 'b' : 'w'];
    side[type] = (side[type] ?? 0) + 1;
  }
  return counts;
}

function compare(start: Counts, now: Counts): Material {
  const points = (c: Color) => ORDER.reduce((sum, t) => sum + (now[c][t] ?? 0) * POINTS[t], 0);
  const lost = (c: Color) => {
    const gone = (t: string) => (start[c][t] ?? 0) - (now[c][t] ?? 0);
    // Every piece beyond what a side started with was a pawn that made it, not one that was taken.
    const promoted = ORDER.reduce((sum, t) => sum + (t === 'p' ? 0 : Math.max(0, -gone(t))), 0);
    return ORDER.flatMap((t) => Array<string>(Math.max(0, gone(t) - (t === 'p' ? promoted : 0))).fill(t));
  };
  return { taken: { w: lost('b'), b: lost('w') }, lead: points('w') - points('b') };
}

/** Material on the board, against what the game started with. */
export const materialOf = (startFen: string, fen: string): Material => compare(countPieces(startFen), countPieces(fen));

/** The same in the fog: `viewer` knows what was taken, but not what enemy pawns have become. */
export function foggedMaterial(startFen: string, fen: string, plies: { color: Color; captured?: string; promotion?: string; to: string; from: string }[], viewer: Color): Material {
  const enemy: Color = viewer === 'w' ? 'b' : 'w';
  const start = countPieces(startFen);
  const now = countPieces(fen);
  now[enemy] = { ...start[enemy] };
  // Taking a promoted piece shows that it was one: it costs a pawn, not one of the original pieces.
  const promoted = new Set<string>();
  for (const m of plies) {
    if (m.color === enemy) {
      if (m.promotion || promoted.has(m.from)) promoted.add(m.to);
      promoted.delete(m.from);
    } else if (m.captured) {
      const type = promoted.delete(m.to) ? 'p' : m.captured;
      now[enemy][type] = (now[enemy][type] ?? 0) - 1;
    }
  }
  return compare(start, now);
}
