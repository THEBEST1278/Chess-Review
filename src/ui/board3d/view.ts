/** Where the camera is. (On its own so tests can work out where a square is drawn.) */
export interface View {
  /** Around the board: 0 is behind White. */
  angle: number;
  /** 0 is straight down. */
  tilt: number;
  /** Distance from the board's middle. */
  zoom: number;
}

export const FOV = 28;
export const HOME: View = { angle: 0, tilt: 0.6, zoom: 20.4 };
export const TARGET: [number, number, number] = [0, 0, 0];

export function eye({ angle, tilt, zoom }: View): [number, number, number] {
  // Seen from a corner the board is wider, so step back.
  const far = zoom * (1 + 0.36 * Math.abs(Math.sin(2 * angle)));
  return [Math.sin(angle) * Math.sin(tilt) * far, Math.cos(tilt) * far, Math.cos(angle) * Math.sin(tilt) * far];
}
