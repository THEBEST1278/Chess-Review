import { Chess, type Move, type Square } from 'chess.js';
import type { Persona, Style } from '../config/personas';
import { uciToMove } from './material';
import type { EngineLine } from './types';
import { winPercent } from './winprob';

const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const CENTER_PAWNS = new Set(['e', 'd', 'c']);
const file = (s: string) => s.charCodeAt(0) - 97;
const rank = (s: string) => Number(s[1]) - 1;
const gap = (a: string, b: string) => Math.max(Math.abs(file(a) - file(b)), Math.abs(rank(a) - rank(b)));
/** How far up the board, seen from the mover's side: 0 to 7. */
const upBoard = (s: string, color: string) => (color === 'w' ? rank(s) : 7 - rank(s));
const kingOf = (chess: Chess, color: 'w' | 'b'): Square => chess.findPiece({ type: 'k', color })[0];
const mirrored = (uci: string) => uci.slice(0, 4).replace(/[1-8]/g, (r) => String(9 - Number(r)));

/** How many times a side attacks the squares around a king. */
export function pressure(chess: Chess, king: Square, by: 'w' | 'b'): number {
  let n = 0;
  for (const f of [-1, 0, 1]) {
    for (const r of [-1, 0, 1]) {
      const [x, y] = [file(king) + f, rank(king) + r];
      if (x >= 0 && x < 8 && y >= 0 && y < 8) n += chess.attackers(('abcdefgh'[x] + (y + 1)) as Square, by).length;
    }
  }
  return n;
}

export interface Situation {
  before: Chess;
  /** The opponent's last move, in UCI. */
  last?: string;
}

/** How much this style likes a move, in win% points. */
export function taste(style: Style, m: Move, { before, last }: Situation): number {
  const enemy = m.color === 'w' ? 'b' : 'w';
  const check = /[+#]$/.test(m.san);
  const early = before.moveNumber() <= 12;
  const castles = m.isKingsideCastle() || m.isQueensideCastle();
  const theirKing = kingOf(before, enemy);
  switch (style) {
    case 'queen': {
      const queen = before.findPiece({ type: 'q', color: m.color })[0];
      const atHome = queen === (m.color === 'w' ? 'd1' : 'd8');
      if (m.piece === 'q') return (atHome ? 24 : 9) + (check ? 5 : 0) + (upBoard(m.to, m.color) > 1 ? 3 : -6);
      // Open the door for her.
      const door = queen && atHome && early && m.piece === 'p' && CENTER_PAWNS.has(m.from[0]) && !before.moves({ square: queen }).length;
      return door ? 14 : 0;
    }
    case 'copy':
      return last && m.lan.slice(0, 4) === mirrored(last) ? 40 : 0;
    case 'greedy':
      return (m.captured ? 9 + VALUE[m.captured] : 0) + (m.promotion ? 6 : 0) + (castles ? -4 : 0);
    case 'pawns':
      return m.piece === 'p' ? 10 + upBoard(m.to, m.color) * 1.2 : castles ? 1 : 0;
    case 'attack': {
      if (m.piece === 'k' && !castles) return early ? -6 : -1;
      const closer = gap(m.from, theirKing) - gap(m.to, theirKing);
      const aim = pressure(new Chess(m.after), theirKing, m.color) - pressure(before, theirKing, m.color);
      const swap = m.captured === 'q' && m.piece === 'q';
      return aim * 1.6 + (check ? 5 : 0) + Math.max(-2, Math.min(2, closer)) + (castles ? 3 : 0) + (swap ? -8 : 0);
    }
    case 'solid':
      return (castles ? 9 : 0) + (m.captured ? -1.5 : 0) + (upBoard(m.to, m.color) <= 3 ? 2 : -1.5) + (m.piece === 'p' && upBoard(m.to, m.color) >= 4 ? -2 : 0) + (m.piece === 'k' && !castles && early ? -4 : 0);
    case 'trade': {
      if (m.captured && m.captured !== 'p' && VALUE[m.captured] >= VALUE[m.piece]) return 5 + (m.captured === 'q' ? 3 : 0);
      // Offering a trade: next to an equal piece that can take it.
      if (m.piece === 'p' || m.piece === 'k') return 0;
      const after = new Chess(m.after);
      return after.attackers(m.to, enemy).some((s) => VALUE[after.get(s)!.type] === VALUE[m.piece]) ? 2.5 : 0;
    }
    case 'boss':
      return 0.3 * taste('attack', m, { before, last });
  }
}

/**
 * The persona's move, from the engine's lines (best first, scores from its own side) for the position after
 * `moves`. A quick win or a forced mate beats any taste. `rng` returns numbers in [0, 1).
 */
export function pickPersonaMove(lines: EngineLine[], persona: Persona, before: Chess, last: string | undefined, rng: () => number): string {
  const legal = before.moves({ verbose: true });
  if (!legal.length) throw new Error('No legal moves.');
  const options = lines.flatMap((l) => {
    const move = legal.find((m) => m.lan === l.move);
    return move ? [{ move, win: winPercent(l.score), mate: l.score.type === 'mate' && l.score.value > 0 ? l.score.value : 0 }] : [];
  });
  if (!options.length) return legal[Math.min(legal.length - 1, Math.floor(rng() * legal.length))].lan;
  const mates = options.filter((o) => o.mate).sort((a, b) => a.mate - b.mate);
  if (mates.length) return mates[0].move.lan;

  const best = Math.max(...options.map((o) => o.win));
  const allowed = rng() < persona.slip ? persona.maxLoss * 2.2 : persona.maxLoss;
  const kept = options.filter((o) => best - o.win <= allowed);
  const scores = kept.map((o) => o.win + taste(persona.style, o.move, { before, last }));
  const top = Math.max(...scores);
  const weights = scores.map((s) => Math.exp((s - top) / persona.temperature));
  let r = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < kept.length; i++) if ((r -= weights[i]) < 0) return kept[i].move.lan;
  return kept[kept.length - 1].move.lan;
}

/** The position after these moves, and what the persona needs to know about it. */
export function situation(moves: string[]): { before: Chess; last?: string } {
  const before = new Chess();
  for (const uci of moves) before.move(uciToMove(uci));
  return { before, last: moves[moves.length - 1] };
}

export type Mood = keyof Persona['says'];

/** What a persona has to say about the position: it greets you, and reacts to checks and to pieces being taken. */
export function moodOf(plies: { color: 'w' | 'b'; san: string; captured?: string }[], you: 'w' | 'b', winner?: 'w' | 'b' | null): Mood | null {
  if (winner !== undefined) return winner === null ? 'draw' : winner === you ? 'beaten' : 'won';
  if (plies.length < 2) return 'hello';
  // Your move and the answer to it stay up together.
  const lately = plies.slice(-2);
  const [mine, yours] = [lately.find((p) => p.color !== you), lately.find((p) => p.color === you)];
  if (mine && /\+$/.test(mine.san)) return 'check';
  if (yours?.captured && yours.captured !== 'p') return 'lost';
  if (mine?.captured && mine.captured !== 'p') return 'took';
  return null;
}

/** Which personas you have beaten; `clean` without ever taking a move back. */
export type Trophies = Record<string, { wins: number; clean: boolean }>;
export function addWin(t: Trophies, id: string, tookBack: boolean): Trophies {
  const had = t[id];
  return { ...t, [id]: { wins: (had?.wins ?? 0) + 1, clean: !!had?.clean || !tookBack } };
}
