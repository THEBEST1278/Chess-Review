/** The road up the ladder: three rows joined by two bends, from the bottom left to the crown at the top right. */
import type { Persona } from '../config/personas';
import type { Trophies } from './persona';
import { isBeaten } from './ladder';

export const ROAD = { width: 380, height: 398 };
const [LEFT, RIGHT] = [90, 290];
const ROWS = [322, 192, 62];
const LEAD = 56; // before the first stop
const GAP = 100; // between stops in a row
const R = 65; // of the bends
const BEND = Math.PI * R;
const ROW = RIGHT - LEFT;
/** How far from the next opponent the pawn waits. */
const WAIT = 47;

export interface Spot {
  x: number;
  y: number;
  /** Which way the road goes, in degrees. */
  turn: number;
}

/** Eight opponents and the finish: how far along the road each one is. */
export const STOPS: number[] = Array.from({ length: 9 }, (_, i) => LEAD + i * GAP + Math.floor(i / 3) * (BEND - GAP));
export const ROAD_LENGTH = STOPS[8];
/** Where the pawn stands after this many wins: just before the next opponent, or on the finish. */
export const waitAt = (wins: number): number => (wins >= STOPS.length - 1 ? ROAD_LENGTH : STOPS[Math.max(0, wins)] - WAIT);

export function pointAt(along: number): Spot {
  let s = along - LEAD;
  if (s <= ROW) return { x: LEFT + s, y: ROWS[0], turn: 0 };
  s -= ROW;
  if (s <= BEND) {
    const a = s / R;
    return { x: RIGHT + R * Math.sin(a), y: ROWS[0] - R + R * Math.cos(a), turn: (-a * 180) / Math.PI };
  }
  s -= BEND;
  if (s <= ROW) return { x: RIGHT - s, y: ROWS[1], turn: 180 };
  s -= ROW;
  if (s <= BEND) {
    const a = s / R;
    return { x: LEFT - R * Math.sin(a), y: ROWS[1] - R + R * Math.cos(a), turn: 180 + (a * 180) / Math.PI };
  }
  return { x: LEFT + s - BEND, y: ROWS[2], turn: 0 };
}

export interface Tile extends Spot {
  s: number;
  dark: boolean;
}
/** Two lanes of squares, colored like a chess board. */
export const TILE = 13;
export const TILES: Tile[] = Array.from({ length: Math.ceil((ROAD_LENGTH + 20) / TILE) }, (_, i) => {
  const s = (i + 0.5) * TILE;
  const at = pointAt(s);
  const a = (at.turn * Math.PI) / 180;
  return [-1, 1].map((lane) => ({ s, turn: at.turn, x: at.x - (Math.sin(a) * lane * TILE) / 2, y: at.y + (Math.cos(a) * lane * TILE) / 2, dark: (i + (lane > 0 ? 1 : 0)) % 2 === 1 }));
}).flat();

/** How many are behind you: everyone before the first one still to beat. */
export function stepsOf(won: Trophies, people: Persona[]): number {
  const i = people.findIndex((p) => !isBeaten(won, p));
  return i < 0 ? people.length : i;
}
