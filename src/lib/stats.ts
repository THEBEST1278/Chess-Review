/** What reviewed games say about a player. */
import type { ParsedGame, Ply } from './pgn';
import type { GameReport } from './review';
import type { Color } from './types';

export const PHASES = ['opening', 'middlegame', 'endgame'] as const;
export type Phase = (typeof PHASES)[number];
export type GameResult = 'win' | 'draw' | 'loss';

/** Your moves in a phase, and how many were mistakes, blunders or missed chances. */
export interface PhaseCount {
  moves: number;
  slips: number;
}
export interface GameStat {
  id: string;
  /** When it was played (ms). */
  at: number;
  player: string;
  rival: string;
  color: Color;
  result: GameResult | null;
  /** "Sicilian Defense", without the variation. */
  opening: string | null;
  accuracy: number;
  /** Your brilliant moves, if there were any. */
  brilliants?: number;
  phases: Record<Phase, PhaseCount>;
}

const LIMIT = 500;
const OPENING_MOVES = 10;
const ENDGAME_PIECES = 6;
const SLIPS = new Set(['mistake', 'blunder', 'miss']);

/** The endgame has at most six pieces besides kings and pawns; before that, the first ten moves are the opening. */
export function phaseOf(ply: Pick<Ply, 'fenBefore' | 'moveNumber'>): Phase {
  const pieces = ply.fenBefore.split(' ')[0].match(/[qrbn]/gi)?.length ?? 0;
  return pieces <= ENDGAME_PIECES ? 'endgame' : ply.moveNumber <= OPENING_MOVES ? 'opening' : 'middlegame';
}

const RESULTS: Record<string, Record<Color, GameResult>> = {
  '1-0': { w: 'win', b: 'loss' },
  '0-1': { w: 'loss', b: 'win' },
  '1/2-1/2': { w: 'draw', b: 'draw' },
};

export function statOf(game: ParsedGame, report: GameReport, opening: string | undefined, info: { id: string; at: number; color: Color; player: string; rival: string }): GameStat | null {
  const accuracy = report.accuracy[info.color];
  if (accuracy === null) return null;
  const phases = { opening: { moves: 0, slips: 0 }, middlegame: { moves: 0, slips: 0 }, endgame: { moves: 0, slips: 0 } };
  game.plies.forEach((ply, i) => {
    const m = report.moves[i];
    if (ply.color !== info.color || !m) return;
    const p = phases[phaseOf(ply)];
    p.moves++;
    if (SLIPS.has(m.classification)) p.slips++;
  });
  const brilliants = game.plies.filter((ply, i) => ply.color === info.color && report.moves[i]?.classification === 'brilliant').length;
  return { ...info, ...(brilliants && { brilliants }), result: RESULTS[game.headers.Result ?? '']?.[info.color] ?? null, opening: opening?.split(':')[0].trim() || null, accuracy, phases };
}

/** The day in a PGN's headers, if there is one. */
export function dateOf(headers: Record<string, string>): number | null {
  const [, y, m, d] = (headers.UTCDate ?? headers.Date ?? '').match(/^(\d{4})\.(\d\d)\.(\d\d)$/) ?? [];
  return y ? new Date(Number(y), Number(m) - 1, Number(d), 12).getTime() : null;
}

/** Oldest first; a game reviewed again replaces itself. */
export const addStat = (all: GameStat[], stat: GameStat): GameStat[] => [...all.filter((s) => s.id !== stat.id), stat].sort((a, b) => a.at - b.at).slice(-LIMIT);

export function readStats(raw: unknown): GameStat[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is GameStat =>
      !!s && [s.id, s.player, s.rival].every((x) => typeof x === 'string') && Number.isFinite(s.at) && Number.isFinite(s.accuracy) && (s.color === 'w' || s.color === 'b') && PHASES.every((p) => Number.isFinite(s.phases?.[p]?.moves) && Number.isFinite(s.phases[p].slips)),
  );
}

export const average = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** For each game, the average accuracy of it and the few before it. */
export const trend = (games: GameStat[], over = 5): number[] => games.map((_, i) => average(games.slice(Math.max(0, i - over + 1), i + 1).map((g) => g.accuracy))!);

export type Tally = Record<GameResult, number>;
export function tally(games: GameStat[]): Tally & { played: number; score: number } {
  const of = (r: GameResult) => games.filter((g) => g.result === r).length;
  const [win, draw, loss] = [of('win'), of('draw'), of('loss')];
  const played = win + draw + loss;
  return { win, draw, loss, played, score: played ? (win + draw / 2) / played : 0 };
}

export interface OpeningStat extends ReturnType<typeof tally> {
  name: string;
  color: Color;
  accuracy: number;
}
/** Openings by color, the most played first. */
export function byOpening(games: GameStat[]): OpeningStat[] {
  const groups = new Map<string, GameStat[]>();
  for (const g of games) if (g.opening && g.result) groups.set(g.color + g.opening, [...(groups.get(g.color + g.opening) ?? []), g]);
  return [...groups.values()]
    .map((list) => ({ name: list[0].opening!, color: list[0].color, accuracy: average(list.map((g) => g.accuracy))!, ...tally(list) }))
    .sort((a, b) => b.played - a.played || b.score - a.score || a.name.localeCompare(b.name));
}

/** Slips per 100 moves; null until there are enough moves to say. */
export const ENOUGH_MOVES = 30;
export function slipRates(games: GameStat[]): { phase: Phase; moves: number; slips: number; rate: number | null }[] {
  return PHASES.map((phase) => {
    const moves = games.reduce((n, g) => n + g.phases[phase].moves, 0);
    const slips = games.reduce((n, g) => n + g.phases[phase].slips, 0);
    return { phase, moves, slips, rate: moves >= ENOUGH_MOVES ? (slips / moves) * 100 : null };
  });
}
