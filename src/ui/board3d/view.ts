/** Where the camera is. (On its own so tests can work out where a square is drawn.) */
export interface View {
  /** Around the board: 0 is behind White. */
  angle: number;
  /** 0 is straight down. */
  tilt: number;
}

export const FOV = 28;
export const HOME: View = { angle: 0, tilt: 0.6 };
export const TARGET: [number, number, number] = [0, 0, 0];

/** How far back to stand, and how far to shift the picture up, so the board fills a view of this shape. */
export interface Fit {
  distance: number;
  shift: number;
}

/** The outermost points: the frame's corners and the tops of the pieces in the back rows. */
const edges = (reach: number, depth: number) => [-1, 1].flatMap((side): [number, number][] => [
  [-depth, reach * side],
  [0, reach * side],
  [1.35, 3.6 * side],
]);
const FILL = 0.965;
const LENS = 1 / Math.tan((FOV * Math.PI) / 360);

/** `aspect` is width / height; the board reaches that far from its middle, and is that thick. */
export function fit(aspect: number, reach = 4.35, thick = 0.3): Fit {
  const outline = edges(reach, thick);
  const { tilt } = HOME;
  const look = (distance: number) => {
    const points = outline.map(([y, z]) => {
      const depth = distance - y * Math.cos(tilt) - z * Math.sin(tilt);
      return { x: (LENS * reach) / depth / aspect, y: (LENS * (y * Math.sin(tilt) - z * Math.cos(tilt))) / depth };
    });
    const top = Math.max(...points.map((p) => p.y));
    const bottom = Math.min(...points.map((p) => p.y));
    return { fits: Math.max(...points.map((p) => p.x)) <= FILL && (top - bottom) / 2 <= FILL, shift: -(top + bottom) / 2 };
  };
  let [near, far] = [8, 60];
  for (let i = 0; i < 30; i++) {
    const middle = (near + far) / 2;
    if (look(middle).fits) far = middle;
    else near = middle;
  }
  return { distance: far, shift: look(far).shift };
}

export function eye({ angle, tilt }: View, distance: number): [number, number, number] {
  // Seen from a corner the board is wider, so step back.
  const far = distance * (1 + 0.36 * Math.abs(Math.sin(2 * angle)));
  return [Math.sin(angle) * Math.sin(tilt) * far, Math.cos(tilt) * far, Math.cos(angle) * Math.sin(tilt) * far];
}
