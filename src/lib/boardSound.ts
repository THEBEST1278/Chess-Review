/** Which sound a change on the board makes. */
export type BoardSound = 'move' | 'capture' | 'check' | 'mate' | 'boom';

export interface Heard {
  fen: string;
  lastMove?: string[];
  check: boolean;
  mate: boolean;
  boom: boolean;
  /** In the fog only the pieces of this side are always in sight, so only they may be counted. */
  fogFor?: 'white' | 'black';
}

const count = (fen: string, of: RegExp) => fen.split(' ')[0].match(of)?.length ?? 0;

export function soundFor(before: Heard, now: Heard): BoardSound | null {
  // Without a last move this is a new position, not a move.
  if (before.fen === now.fen || !now.lastMove) return null;
  if (now.boom) return 'boom';
  if (now.mate) return 'mate';
  if (now.check) return 'check';
  const seen = now.fogFor === 'white' ? /[A-Z]/g : now.fogFor === 'black' ? /[a-z]/g : /[a-z]/gi;
  return count(now.fen, seen) < count(before.fen, seen) ? 'capture' : 'move';
}
