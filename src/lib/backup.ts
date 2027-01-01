/** A backup of everything Ply keeps in this browser, as one JSON file. */
import { PERSONAS, REMATCHES } from '../config/personas';
import { readDaily } from './daily';
import { readCards, readOwnLines } from './drill';
import { readMistakes } from './mistakes';
import { readProgress } from './puzzles';
import { readRush } from './rush';
import { readStats } from './stats';
import { PREFIX } from './storage';

const APP = 'ply-chess';
const FORMAT = 1;
export const LAST_BACKUP_KEY = 'lastBackup';
/** Far more than Ply can store in a browser. */
export const MAX_BACKUP_BYTES = 12_000_000;

/**
 * What goes into the file. Left out on purpose: `lichessAuth` (whoever has the file could play as you) and
 * `liveGame` (what keeps Stockfish shut during an online game).
 */
const KINDS = {
  text: ['site', 'lastUsername', 'lastLichessUsername', 'preset', 'engine', 'customAgainst', 'playColor', 'playPersona', 'variantPick', 'statsPlayer', 'gamesFrom', 'mistakePlayer', 'trainMode'],
  number: ['playLevel', 'personaCounted', 'pathSeen', 'clockMinutes'],
  flag: ['hideChat', 'exploreReplies', 'friendAutoFlip', 'playByLevel', 'playAnyone'],
  list: ['mistakes', 'gamesLookedAt', 'gameStats', 'plyGames', 'ownLines', 'endgamesDone', 'feats'],
  object: ['boardPrefs', 'puzzles', 'drillCards', 'puzzleRush', 'personaWins', 'daily', 'guessRun', 'guessBest', 'badges', 'trainSession', 'playGame', 'variantGame', 'friendGame', 'customFriendGame', 'customSetup', 'onlinePick', 'friendNames'],
} as const;
type Kind = keyof typeof KINDS;
const KIND_OF = new Map<string, Kind>((Object.keys(KINDS) as Kind[]).flatMap((k) => KINDS[k].map((key): [string, Kind] => [key, k])));
export const BACKUP_KEYS = [...KIND_OF.keys()];

const fits = (kind: Kind, v: unknown): boolean => {
  switch (kind) {
    case 'text':
      return typeof v === 'string' && v.length < 200;
    case 'number':
      return Number.isFinite(v);
    case 'flag':
      return typeof v === 'boolean';
    case 'list':
      return Array.isArray(v);
    case 'object':
      return !!v && typeof v === 'object'; // friendNames is a pair
  }
};

export type Saved = Record<string, unknown>;
export interface Backup {
  savedAt: number;
  data: Saved;
}
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Everything worth keeping that is stored now. */
export function collect(store: Store): Saved {
  const data: Saved = {};
  for (const [key, kind] of KIND_OF) {
    try {
      const value: unknown = JSON.parse(store.getItem(PREFIX + key) ?? 'null');
      if (fits(kind, value)) data[key] = value;
    } catch {
      /* unreadable: not worth keeping */
    }
  }
  return data;
}

export const writeBackup = (data: Saved, now: number): string => JSON.stringify({ app: APP, format: FORMAT, savedAt: new Date(now).toISOString(), data });

/** ply-backup-2026-12-31.json, by the clock on the wall. */
export function backupName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `ply-backup-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`;
}

/** Read a backup file; throws an Error that says what is wrong with it. Unknown or misshapen parts are dropped. */
export function readBackup(text: string): Backup {
  let raw: { app?: unknown; format?: unknown; savedAt?: unknown; data?: unknown } | null = null;
  try {
    raw = JSON.parse(text);
  } catch {
    /* reported below */
  }
  if (!raw || raw.app !== APP || !raw.data || typeof raw.data !== 'object') throw new Error('That isn’t a Ply backup file.');
  if (typeof raw.format !== 'number' || raw.format > FORMAT) throw new Error('That backup comes from a newer version of Ply. Refresh this page and try again.');
  const from = raw.data as Saved;
  const data: Saved = {};
  for (const [key, kind] of KIND_OF) if (Object.hasOwn(from, key) && fits(kind, from[key])) data[key] = from[key];
  if (!Object.keys(data).length) throw new Error('That backup is empty.');
  return { savedAt: Date.parse(String(raw.savedAt)) || 0, data };
}

/** Put a backup in place of what is stored now. If it doesn't fit, everything goes back to how it was. */
export function restore(store: Store, data: Saved): void {
  const before = BACKUP_KEYS.map((key): [string, string | null] => [PREFIX + key, store.getItem(PREFIX + key)]);
  const clear = () => before.forEach(([key]) => store.removeItem(key));
  try {
    clear();
    for (const [key, value] of Object.entries(data)) if (KIND_OF.has(key)) store.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    clear();
    for (const [key, value] of before) if (value !== null) store.setItem(key, value);
    throw new Error('There isn’t enough room in this browser for that backup. Nothing was changed.');
  }
}

export interface Summary {
  rating: number | null;
  solved: number;
  rush: number;
  beaten: number;
  rematches: number;
  /** Longest streak of daily goals. */
  streak: number;
  mistakes: number;
  games: number;
  lines: number;
}

/** The part of it people care about, to compare two backups. */
export function summarize(data: Saved): Summary {
  const progress = readProgress(data.puzzles ?? null);
  const wins = (data.personaWins ?? {}) as Record<string, { wins?: number } | null>;
  const beaten = (list: { id: string }[]) => list.filter((p) => wins[p.id]?.wins).length;
  return {
    rating: progress?.played ? Math.round(progress.rating) : null,
    solved: progress?.solved ?? 0,
    rush: readRush(data.puzzleRush ?? null).best,
    beaten: beaten(PERSONAS),
    rematches: beaten(REMATCHES),
    streak: readDaily(data.daily ?? null, '').best,
    mistakes: readMistakes(data.mistakes ?? null).length,
    games: readStats(data.gameStats ?? null).length,
    lines: Object.keys(readCards(data.drillCards ?? null)).length + readOwnLines(data.ownLines ?? null).length,
  };
}
export const hasProgress = (s: Summary): boolean => Object.values(s).some((v) => !!v);
