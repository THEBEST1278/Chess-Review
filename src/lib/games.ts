/** What the game lists need from any chess site, and the helpers that work on it. */

export interface GameSide {
  /** What the game did to the rating, where the site tells. */
  ratingDiff?: number;
  username: string;
  rating: number;
  result: string;
}

export interface SiteGame {
  url: string;
  pgn: string;
  timeControl: string;
  timeClass: TimeClass;
  endTime: number;
  rated: boolean;
  rules: string;
  white: GameSide;
  black: GameSide;
}

export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'classical' | 'daily';
export type Outcome = 'win' | 'loss' | 'draw';

export class SiteError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const DRAW_CODES = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);

export function normalizeUsername(input: string): string {
  return input.trim().replace(/^@/, '').toLowerCase();
}

export function isValidUsername(u: string): boolean {
  return /^[a-z0-9_-]{2,50}$/i.test(u);
}

export function playerColor(game: SiteGame, username: string): 'w' | 'b' | null {
  const u = normalizeUsername(username);
  if (game.white.username.toLowerCase() === u) return 'w';
  if (game.black.username.toLowerCase() === u) return 'b';
  return null;
}

export function outcomeFor(game: SiteGame, color: 'w' | 'b'): Outcome {
  const result = (color === 'w' ? game.white : game.black).result;
  if (result === 'win') return 'win';
  if (DRAW_CODES.has(result)) return 'draw';
  return 'loss';
}

/** Full-move count from PGN movetext without running a full parse. */
export function countMoves(pgn: string): number {
  const movetext = pgn
    .replace(/^\s*\[[^\]]*\]\s*$/gm, '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ');
  const plies = movetext
    .split(/\s+/)
    .map((t) => t.replace(/^\d+\.(\.\.)?/, ''))
    .filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).length;
  return Math.ceil(plies / 2);
}

/** "3 min", "10 | 5", "1 day" from Chess.com's time_control ("180", "600+5", "1/86400"). */
export function formatTimeControl(tc: string): string {
  if (tc.includes('/')) {
    const secs = Number(tc.split('/')[1]);
    const days = Math.round(secs / 86400);
    return days ? `${days} day${days > 1 ? 's' : ''}` : tc;
  }
  const [base, inc] = tc.split('+').map(Number);
  if (!Number.isFinite(base)) return tc;
  const mins = base >= 60 ? `${base / 60}` : `${base}s`;
  return inc ? `${mins} | ${inc}` : base >= 60 ? `${mins} min` : mins;
}
