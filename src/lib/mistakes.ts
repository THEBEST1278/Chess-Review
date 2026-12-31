/** Practice positions made from the mistakes in reviewed games. */
import { isDue, type Card } from './drill';
import type { ParsedGame } from './pgn';
import type { GameReport } from './review';
import type { Color } from './types';

export type MistakeKind = 'mistake' | 'blunder' | 'miss';

export interface Mistake {
  /** Game id, '#' and the ply. */
  id: string;
  game: string;
  /** Whose mistake it was, as named in the game. */
  player: string;
  rival: string;
  /** Before the mistake. */
  fen: string;
  /** The opponent's move that led there, if there was one. */
  setup?: { fen: string; uci: string };
  played: string;
  playedSan: string;
  kind: MistakeKind;
  /** Moves known to be good, the best one first. */
  good: string[];
  /** The mover's chances (0..1) with the best move. */
  ep: number;
  /** How the game should have gone on, starting with the best move. */
  line: string[];
  savedAt: number;
  card?: Card;
  /** Not to be shown again. */
  gone?: boolean;
}

/** A move that gives up less than this (in expected points) is good enough. */
export const GOOD_ENOUGH = 0.05;
const LINE_MOVES = 5;
const LIMIT = 300;
const KINDS: readonly string[] = ['mistake', 'blunder', 'miss'];

interface GameInfo {
  id: string;
  color: Color;
  player: string;
  rival: string;
}

export function mistakesOf(game: ParsedGame, report: GameReport, info: GameInfo, now: number): Mistake[] {
  return report.moves.flatMap((m, i) => {
    if (!m || m.color !== info.color || !KINDS.includes(m.classification)) return [];
    const ply = game.plies[i];
    const { best, second, bestMove, lines } = m.evaluation;
    const good = [bestMove];
    if (second && best.ep - second.ep < GOOD_ENOUGH) good.push(second.move);
    const prev = game.plies[i - 1];
    return [
      {
        id: `${info.id}#${i}`,
        game: info.id,
        player: info.player,
        rival: info.rival,
        fen: ply.fenBefore,
        ...(prev && { setup: { fen: prev.fenBefore, uci: prev.uci } }),
        played: ply.uci,
        playedSan: ply.san,
        kind: m.classification as MistakeKind,
        good,
        ep: best.ep,
        line: (lines[0]?.pv.length ? lines[0].pv : [bestMove]).slice(0, LINE_MOVES),
        savedAt: now,
      },
    ];
  });
}

/** Put a game's mistakes in the collection. A game reviewed again (deeper, say) replaces its old ones but keeps what was learned. */
export function mergeGame(all: Mistake[], game: string, found: Mistake[]): Mistake[] {
  const old = new Map(all.filter((m) => m.game === game).map((m) => [m.id, m]));
  const fresh = found.map((m) => {
    const was = old.get(m.id);
    return was ? { ...m, savedAt: was.savedAt, ...(was.card && { card: was.card }), ...(was.gone && { gone: true }) } : m;
  });
  return [...all.filter((m) => m.game !== game), ...fresh].sort((a, b) => a.savedAt - b.savedAt).slice(-LIMIT);
}

export function readMistakes(raw: unknown): Mistake[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (m): m is Mistake =>
      !!m && [m.id, m.game, m.player, m.rival, m.fen, m.played, m.playedSan].every((x) => typeof x === 'string') && Number.isFinite(m.ep) && Number.isFinite(m.savedAt) && [m.good, m.line].every((l) => Array.isArray(l) && l.length > 0) && KINDS.includes(m.kind),
  );
}

export const playersOf = (all: Mistake[]): string[] => [...new Set(all.filter((m) => !m.gone).map((m) => m.player))];

/** Never solved, or due again; newest games first. */
export const toPractice = (all: Mistake[], player: string | null, now: number): Mistake[] =>
  all.filter((m) => !m.gone && (!player || m.player === player) && (!m.card || isDue(m.card, now))).reverse();
