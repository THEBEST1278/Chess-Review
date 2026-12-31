/** Beat one character to meet the next. After all of them, each comes back stronger. */
import { PERSONAS, REMATCHES, type Persona } from '../config/personas';
import type { Trophies } from './persona';

export const isBeaten = (won: Trophies, p: Persona): boolean => (won[p.id]?.wins ?? 0) > 0;
export const beatenOf = (won: Trophies, list: Persona[]): number => list.filter((p) => isBeaten(won, p)).length;
export const rematchesOpen = (won: Trophies): boolean => beatenOf(won, PERSONAS) === PERSONAS.length;

/** Everyone up to the hardest one you have beaten, and the one after that; all rematches once the ladder is done. */
export function isOpen(won: Trophies, p: Persona): boolean {
  const i = PERSONAS.indexOf(p);
  return i < 0 ? rematchesOpen(won) : PERSONAS.slice(Math.max(0, i - 1)).some((x) => isBeaten(won, x)) || i === 0;
}

/** The one to beat to open this one. */
export const keyTo = (p: Persona): Persona | undefined => PERSONAS[PERSONAS.indexOf(p) - 1];

/** Who comes next: up the ladder, then the rematches, then whoever was only beaten with take-backs. */
export function nextRival(won: Trophies): Persona {
  const all = [...PERSONAS, ...REMATCHES];
  return all.find((p) => !isBeaten(won, p)) ?? all.find((p) => !won[p.id].clean) ?? all[all.length - 1];
}
