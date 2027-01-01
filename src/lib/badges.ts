/** Badges: worked out from what Ply already remembers, and kept once earned. */
import { ACCURATE_MOVES, BADGES, QUICK_MATE, RATED_PUZZLES, STRONG_LEVEL, type BadgeInfo } from '../config/badges';
import { ENDGAMES } from '../config/endgames';
import { PERSONAS, REMATCHES } from '../config/personas';
import { VARIANTS } from '../config/variants';
import type { Daily } from './daily';
import type { Cards } from './drill';
import { fullMoves, type PastGame } from './history';
import type { Mistake } from './mistakes';
import type { Trophies } from './persona';
import type { PuzzleProgress } from './puzzles';
import { PHASES, type GameStat } from './stats';

/** What is saved in this browser. */
export interface Memory {
  past: PastGame[];
  trophies: Trophies;
  puzzles: PuzzleProgress | null;
  rush: number;
  cards: Cards;
  endgames: string[];
  mistakes: Mistake[];
  famous: Record<string, number>;
  daily: Daily;
  stats: GameStat[];
  feats: string[];
}

export interface Facts {
  wins: number;
  cleanWins: number;
  quickMates: number;
  clockWins: number;
  strongWins: number;
  onlineWins: number;
  friendGames: number;
  characters: number;
  cleanCharacters: number;
  rematches: number;
  puzzles: number;
  puzzleRating: number;
  rush: number;
  lines: number;
  endgames: number;
  fixed: number;
  famous: number;
  famousBest: number;
  streak: number;
  brilliants: number;
  accuracy: number;
  reviews: number;
  variants: number;
}

/** Things nothing else keeps track of. */
export const ONLINE_WIN = 'online';
export const variantFeat = (id: string) => `variant:${id}`;
export const readFeats = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string'))] : []);

const movesIn = (s: GameStat) => PHASES.reduce((n, p) => n + s.phases[p].moves, 0);

export function factsOf(r: Memory): Facts {
  const won = r.past.filter((g) => g.bot && g.result?.winner === g.bot.color);
  const beaten = (list: typeof PERSONAS, clean = false) => list.filter((p) => (r.trophies[p.id]?.wins ?? 0) > 0 && (!clean || r.trophies[p.id].clean)).length;
  const everyone = [...PERSONAS, ...REMATCHES];
  // Characters were counted before games were kept, and old games make room for new ones.
  const personaWins = everyone.reduce((n, p) => n + (r.trophies[p.id]?.wins ?? 0), 0);
  const scores = Object.values(r.famous);
  return {
    wins: personaWins + won.filter((g) => !g.bot!.persona).length,
    cleanWins: won.filter((g) => !g.bot!.tookBack && !g.bot!.hinted).length + beaten(everyone, true),
    quickMates: won.filter((g) => g.result!.reason === 'checkmate' && fullMoves(g) <= QUICK_MATE).length,
    clockWins: won.filter((g) => g.minutes).length,
    strongWins: won.filter((g) => !g.bot!.persona && g.bot!.level >= STRONG_LEVEL).length,
    onlineWins: r.feats.includes(ONLINE_WIN) ? 1 : 0,
    friendGames: r.past.filter((g) => g.names && g.result).length,
    characters: beaten(PERSONAS),
    cleanCharacters: beaten(PERSONAS, true),
    rematches: beaten(REMATCHES),
    puzzles: r.puzzles?.solved ?? 0,
    puzzleRating: r.puzzles && r.puzzles.played >= RATED_PUZZLES ? Math.round(r.puzzles.rating) : 0,
    rush: r.rush,
    lines: Object.values(r.cards).filter((c) => c.level > 0).length,
    endgames: ENDGAMES.filter((e) => r.endgames.includes(e.id)).length,
    fixed: r.mistakes.filter((m) => (m.card?.level ?? 0) > 0).length,
    famous: scores.length,
    famousBest: Math.max(0, ...scores),
    streak: r.daily.best,
    brilliants: r.stats.reduce((n, s) => n + (s.brilliants ?? 0), 0),
    accuracy: Math.floor(Math.max(0, ...r.stats.filter((s) => movesIn(s) >= ACCURATE_MOVES).map((s) => s.accuracy))),
    reviews: r.stats.length,
    variants: VARIANTS.filter((v) => r.feats.includes(variantFeat(v.id))).length,
  };
}

export interface Earned {
  /** When each was noticed (ms); 0 for those already earned before there were badges. */
  at: Record<string, number>;
  /** Not looked at yet. */
  fresh: string[];
}

export function readEarned(raw: unknown): Earned | null {
  const r = raw as Partial<Earned> | null;
  if (!r || typeof r !== 'object' || !r.at || typeof r.at !== 'object') return null;
  const at = Object.fromEntries(Object.entries(r.at).filter(([, t]) => Number.isFinite(t)));
  return { at, fresh: Array.isArray(r.fresh) ? r.fresh.filter((id) => id in at) : [] };
}

/** Adds what is newly earned. A badge is never taken back. Returns the same object if nothing is new. */
export function award(had: Earned | null, facts: Facts, now: number): Earned {
  const { at, fresh } = had ?? { at: {}, fresh: [] };
  const won = BADGES.filter((b) => !(b.id in at) && b.have(facts) >= b.want).map((b) => b.id);
  if (had && !won.length) return had;
  return { at: { ...at, ...Object.fromEntries(won.map((id) => [id, had ? now : 0])) }, fresh: [...fresh, ...won] };
}

export const countEarned = (e: Earned): number => BADGES.filter((b) => b.id in e.at).length;

/** The one to show first: the newest not seen yet, or else the closest to being earned. */
export function spotlight(e: Earned, facts: Facts): BadgeInfo {
  const isNew = BADGES.filter((b) => e.fresh.includes(b.id));
  if (isNew.length) return isNew.reduce((a, b) => (e.at[b.id] > e.at[a.id] ? b : a));
  const left = BADGES.filter((b) => !(b.id in e.at));
  return left.length ? left.reduce((a, b) => (b.have(facts) / b.want > a.have(facts) / a.want ? b : a)) : BADGES[0];
}
