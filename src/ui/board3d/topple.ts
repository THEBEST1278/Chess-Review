/** How a checkmated king falls. (On its own so it can be tested without a 3D view.) */
export const TOPPLE_MS = 1150;
/** When it hits the board, as a part of the whole. */
export const LANDS = 0.72;
const WOBBLES = 0.42;

/** How far over the king is at 0..1 of the fall: 0 is standing, 1 is flat on the board. */
export function lean(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  // Sways harder and harder...
  if (t < WOBBLES) return 0.11 * (t / WOBBLES) * Math.sin((t / WOBBLES) * Math.PI * 4);
  // ...goes over, faster and faster...
  if (t < LANDS) return ((t - WOBBLES) / (LANDS - WOBBLES)) ** 2.2;
  // ...and bounces, once properly and once barely.
  const b = (t - LANDS) / (1 - LANDS);
  return 1 - (b < 0.6 ? 0.09 * Math.sin((b / 0.6) * Math.PI) : 0.025 * Math.sin(((b - 0.6) / 0.4) * Math.PI));
}

export interface Pose {
  /** Sideways and up, from the middle of the square. */
  x: number;
  y: number;
  angle: number;
}

/** Where a king of this size is while it leans over its own edge; it slides so it ends up lying across its square. */
export function pose(amount: number, height: number, radius: number): Pose {
  // Past flat, because the head is thinner than the foot.
  const angle = amount * (Math.PI / 2 + Math.atan((radius * 0.6) / height));
  const over = Math.abs(angle);
  const slip = Math.max(0, amount) * (radius + height / 2);
  return { x: Math.sign(angle) * radius * (1 - Math.cos(over)) - slip, y: radius * Math.sin(over), angle };
}
