/** The 3D pieces, modelled in code. One square is 1 wide; figures face the viewer (+z). */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, ConeGeometry, CylinderGeometry, ExtrudeGeometry, LatheGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three';
import type { GlassId } from './glass';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type Skin = 'classic' | 'atomic' | GlassId;

export interface PieceShape {
  /** Has a `lift` for every point: how high it is, from 0 at the foot to 1 at the tip. */
  body: BufferGeometry;
  /** Eyes, slits and the like, in the opposite shade. */
  detail: BufferGeometry | null;
  /** A slightly larger copy, drawn from the inside as an ink line around the piece. */
  outline: BufferGeometry | null;
  height: number;
}

const merge = (parts: BufferGeometry[]): BufferGeometry => {
  const flat = parts.map((g) => {
    const plain = g.index ? g.toNonIndexed() : g;
    plain.deleteAttribute('uv');
    return plain;
  });
  return mergeGeometries(flat);
};

/** Turn a profile of [radius, height] points around; smooth where it curves. */
const lathe = (points: [number, number][]) => new LatheGeometry(points.map(([r, y]) => new Vector2(r, y)), 36);
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => new SphereGeometry(r, 24, 16).scale(sx, sy, sz).translate(x, y, z);
const tube = (points: [number, number, number][], r: number, closedEnds = true) => {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  const parts: BufferGeometry[] = [new TubeGeometry(curve, points.length * 6, r, 12)];
  if (closedEnds) for (const p of [points[0], points[points.length - 1]]) parts.push(ball(r, ...p));
  return merge(parts);
};
/** A horn: a tube that gets thinner towards its tip. */
const horn = (points: [number, number, number][], r: number) => {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  const n = 14;
  return merge(Array.from({ length: n }, (_, i) => ball(r * (1 - (0.82 * i) / (n - 1)), ...(curve.getPoint(i / (n - 1)).toArray() as [number, number, number]), 1, 1, 1)));
};

/** The foot every classic piece stands on. */
const foot = (r: number): [number, number][] => [[0, 0], [r, 0], [r, 0.05], [r * 0.97, 0.08], [r * 0.86, 0.11], [r * 0.88, 0.14], [r * 0.8, 0.17]];
/** A round collar at height y. */
const collar = (r: number, y: number): [number, number][] => [[r * 0.7, y - 0.03], [r, y - 0.015], [r, y + 0.01], [r * 0.7, y + 0.025]];

/** A horse's head in profile, looking left, as on every chess diagram. */
function horseHead(depth: number, bevel: number): BufferGeometry {
  const s = new Shape();
  s.moveTo(0.2, 0.12);
  s.bezierCurveTo(0.3, 0.42, 0.26, 0.72, 0.1, 0.88);
  s.lineTo(0.08, 1.0);
  s.lineTo(-0.01, 0.9);
  s.bezierCurveTo(-0.1, 0.86, -0.17, 0.74, -0.31, 0.62);
  s.bezierCurveTo(-0.36, 0.56, -0.34, 0.48, -0.27, 0.47);
  s.bezierCurveTo(-0.19, 0.47, -0.15, 0.53, -0.05, 0.53);
  s.bezierCurveTo(-0.02, 0.42, -0.18, 0.36, -0.2, 0.12);
  s.closePath();
  return new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: 0.035, bevelSegments: 4, curveSegments: 14 }).translate(0, 0, -depth / 2);
}

type Maker = () => { body: BufferGeometry[]; detail?: BufferGeometry[] };

const MAKERS: Record<string, Maker> = {
  pawn: () => ({ body: [lathe([...foot(0.28), [0.15, 0.24], [0.1, 0.36], [0.09, 0.44], ...collar(0.16, 0.48), [0.07, 0.52], [0, 0.52]]), ball(0.145, 0, 0.62, 0)] }),
  rook: () => ({
    body: [
      lathe([...foot(0.32), [0.21, 0.24], [0.18, 0.4], [0.18, 0.56], [0.25, 0.62], [0.26, 0.66], [0.26, 0.74], [0.17, 0.74], [0.17, 0.7], [0, 0.7]]),
      ...Array.from({ length: 6 }, (_, i) => new BoxGeometry(0.15, 0.1, 0.09).translate(0, 0.78, 0.215).rotateY((i * Math.PI) / 3)),
    ],
  }),
  bishop: () => ({
    body: [
      lathe([...foot(0.31), [0.17, 0.25], [0.11, 0.4], [0.09, 0.56], ...collar(0.18, 0.62), [0.09, 0.66], [0.15, 0.72], [0.165, 0.79], [0.14, 0.88], [0.08, 0.96], [0.03, 1.0], [0, 1.0]]),
      ball(0.045, 0, 1.03, 0),
    ],
    detail: [new BoxGeometry(0.2, 0.025, 0.14).rotateZ(0.9).translate(0.075, 0.88, 0.09)],
  }),
  queen: () => ({
    body: [
      lathe([...foot(0.34), [0.2, 0.26], [0.13, 0.44], [0.11, 0.66], ...collar(0.21, 0.74), [0.12, 0.79], [0.14, 0.86], [0.23, 1.02], [0.18, 1.02], [0.1, 1.0], [0, 1.05]]),
      ...Array.from({ length: 8 }, (_, i) => ball(0.045, 0, 1.04, 0.205).rotateY((i * Math.PI) / 4)),
      ball(0.065, 0, 1.1, 0),
    ],
  }),
  king: () => ({
    body: [
      lathe([...foot(0.35), [0.21, 0.27], [0.14, 0.46], [0.12, 0.72], ...collar(0.22, 0.8), [0.13, 0.85], [0.15, 0.92], [0.21, 1.06], [0.2, 1.1], [0.1, 1.15], [0, 1.16]]),
      new BoxGeometry(0.06, 0.24, 0.06).translate(0, 1.26, 0),
      new BoxGeometry(0.18, 0.06, 0.06).translate(0, 1.28, 0),
    ],
  }),
  knight: () => {
    const mane = Array.from({ length: 6 }, (_, i) => {
      const a = i / 5;
      return ball(0.055, 0.12 + 0.13 * Math.sin(a * 2.4), 0.86 - a * 0.5, 0, 1, 1.1, 0.9);
    });
    return {
      body: [lathe([...foot(0.32), [0.24, 0.19], [0, 0.2]]), horseHead(0.12, 0.06), ...mane],
      detail: [ball(0.028, -0.09, 0.75, 0.115), ball(0.028, -0.09, 0.75, -0.115), ball(0.016, -0.28, 0.56, 0.1), ball(0.016, -0.28, 0.56, -0.1)],
    };
  },
  frog: () => ({
    body: [
      ball(0.3, 0, 0.24, -0.04, 1, 0.78, 0.95),
      ball(0.27, 0, 0.4, 0.06, 1.05, 0.68, 0.9),
      ball(0.1, -0.15, 0.58, 0.08), ball(0.1, 0.15, 0.58, 0.08),
      ball(0.15, -0.28, 0.16, -0.02, 0.8, 1, 1.3), ball(0.15, 0.28, 0.16, -0.02, 0.8, 1, 1.3),
      ball(0.1, -0.2, 0.05, 0.27, 1.1, 0.5, 1.1), ball(0.1, 0.2, 0.05, 0.27, 1.1, 0.5, 1.1),
    ],
    detail: [
      ball(0.05, -0.15, 0.6, 0.155), ball(0.05, 0.15, 0.6, 0.155),
      tube([[-0.19, 0.42, 0.235], [-0.1, 0.355, 0.295], [0, 0.335, 0.312], [0.1, 0.355, 0.295], [0.19, 0.42, 0.235]], 0.013),
    ],
  }),
  wildebeest: () => {
    const horns: [number, number, number][] = [[0.1, 0.86, 0.02], [0.27, 0.8, 0.02], [0.38, 0.88, 0.02], [0.33, 1.08, 0.02]];
    return {
      body: [
        lathe([...foot(0.32), [0.2, 0.26], [0.16, 0.4], [0.17, 0.56], [0, 0.66]]),
        ball(0.17, 0, 0.76, 0.02, 1, 0.95, 0.95),
        ball(0.125, 0, 0.6, 0.12, 0.95, 1.5, 0.85),
        ball(0.11, 0, 0.47, 0.17, 1.1, 0.75, 0.85),
        new ConeGeometry(0.06, 0.2, 12).rotateX(Math.PI).translate(0, 0.32, 0.15),
        ball(0.07, -0.21, 0.72, 0, 1.4, 0.55, 0.5), ball(0.07, 0.21, 0.72, 0, 1.4, 0.55, 0.5),
        horn(horns, 0.062), horn(horns.map(([x, y, z]) => [-x, y, z]), 0.062),
      ],
      detail: [ball(0.027, -0.1, 0.73, 0.155), ball(0.027, 0.1, 0.73, 0.155), ball(0.02, -0.045, 0.48, 0.262), ball(0.02, 0.045, 0.48, 0.262)],
    };
  },
  snail: () => {
    const turns: [number, number, number][] = Array.from({ length: 22 }, (_, i) => {
      const a = i * 0.62;
      const r = 0.2 * (1 - i / 24);
      return [-0.07 + Math.cos(a) * r, 0.33 + Math.sin(a) * r, 0.05 + i * 0.006];
    });
    return {
      body: [
        ball(0.12, 0, 0.07, 0, 2.9, 0.6, 1.25),
        tube([[0.18, 0.08, 0], [0.29, 0.18, 0], [0.31, 0.34, 0]], 0.075),
        ball(0.09, 0.32, 0.38, 0),
        ball(0.24, -0.07, 0.33, 0, 1, 1, 0.55),
        tube([[0.31, 0.42, 0.04], [0.31, 0.52, 0.06], [0.34, 0.6, 0.08]], 0.016), tube([[0.31, 0.42, -0.04], [0.31, 0.52, -0.06], [0.34, 0.6, -0.08]], 0.016),
        ball(0.03, 0.34, 0.61, 0.08), ball(0.03, 0.34, 0.61, -0.08),
      ],
      detail: [tube(turns, 0.02), tube(turns.map(([x, y, z]) => [x, y, -z]), 0.02), ball(0.018, 0.375, 0.41, 0.06)],
    };
  },
};

/** A fat, rounded foot. */
const stump = (r: number): [number, number][] => [[0, 0], [r * 0.93, 0], [r, 0.04], [r, 0.12], [r * 0.93, 0.17], [r * 0.76, 0.2]];

/** Chunky cartoon figures: wide feet, thin necks, big heads, and no eyes. */
const ATOMIC: Record<string, Maker> = {
  pawn: () => ({ body: [lathe([...stump(0.33), [0.17, 0.3], [0.13, 0.42], ...collar(0.21, 0.46), [0.1, 0.5], [0, 0.5]]), ball(0.205, 0, 0.65, 0)] }),
  rook: () => ({
    body: [
      lathe([...stump(0.38), [0.24, 0.3], [0.2, 0.44], [0.21, 0.54], [0.32, 0.64], [0.34, 0.68], [0.34, 0.8], [0.2, 0.8], [0.2, 0.74], [0, 0.74]]),
      ...Array.from({ length: 5 }, (_, i) => new BoxGeometry(0.19, 0.17, 0.12).translate(0, 0.85, 0.27).rotateY((i * Math.PI * 2) / 5)),
    ],
  }),
  bishop: () => ({
    body: [lathe([...stump(0.36), [0.19, 0.32], [0.13, 0.46], ...collar(0.25, 0.53), [0.14, 0.58], [0.23, 0.67], [0.25, 0.76], [0.21, 0.88], [0.11, 1.0], [0, 1.04]]), ball(0.075, 0, 1.08, 0)],
    detail: [new BoxGeometry(0.26, 0.05, 0.16).rotateZ(0.9).translate(0.1, 0.84, 0.16)],
  }),
  queen: () => ({
    body: [
      lathe([...stump(0.4), [0.23, 0.33], [0.15, 0.5], [0.14, 0.6], ...collar(0.28, 0.67), [0.17, 0.73], [0.2, 0.81], [0.33, 1.0], [0.26, 1.01], [0.12, 0.99], [0, 1.03]]),
      ...Array.from({ length: 7 }, (_, i) => ball(0.085, 0, 1.04, 0.29).rotateY((i * Math.PI * 2) / 7)),
      ball(0.105, 0, 1.09, 0),
    ],
  }),
  king: () => ({
    body: [
      lathe([...stump(0.41), [0.24, 0.34], [0.16, 0.52], [0.15, 0.64], ...collar(0.29, 0.71), [0.16, 0.76], [0.18, 0.82], [0.27, 0.93], [0.25, 0.98], [0.1, 1.02], [0, 1.02]]),
      // Leaning back a little, so the cross can be read from above.
      new BoxGeometry(0.12, 0.46, 0.09).translate(0, 0.21, 0).rotateX(-0.35).translate(0, 0.99, 0),
      new BoxGeometry(0.36, 0.12, 0.09).translate(0, 0.25, 0).rotateX(-0.35).translate(0, 0.99, 0),
    ],
  }),
  knight: () => ({
    body: [
      lathe([...stump(0.38), [0.3, 0.23], [0, 0.25]]),
      horseHead(0.12, 0.07).scale(1.18, 1.1, 1),
      ...Array.from({ length: 5 }, (_, i) => ball(0.1, 0.15 + 0.17 * Math.sin(i * 0.6), 0.95 - i * 0.14, 0)),
    ],
  }),
  frog: () => {
    const { body, detail } = MAKERS.frog();
    return { body, detail: detail!.slice(2) }; // the smile
  },
  wildebeest: () => ({ body: MAKERS.wildebeest().body }),
  snail: () => {
    const { body, detail } = MAKERS.snail();
    return { body, detail: detail!.slice(0, 2) }; // the swirls on its shell
  },
};

/** A thin ring in orbit around a piece. */
const orbit = (r: number, y: number, tilt: number, thick = 0.011) => new TorusGeometry(r, thick, 8, 48).rotateX(Math.PI / 2 - tilt).rotateZ(0.18).translate(0, y, 0);
/** A star with long points up, down and to the sides. */
const star = (r: number, y: number) =>
  [0, 1, 2, 3].map((i) => new ConeGeometry(r * 0.2, r, 4).translate(0, r / 2, 0).rotateZ((i * Math.PI) / 2).translate(0, y, 0));

/** Planets, orbits and stars; the horse and the rest are the classic ones. */
const COSMOS: Record<string, Maker> = {
  pawn: () => ({ body: [lathe([...foot(0.28), [0.15, 0.24], [0.08, 0.36], [0.06, 0.46], [0.09, 0.5], [0, 0.5]]), ball(0.145, 0, 0.62, 0)], detail: [orbit(0.235, 0.62, 0.55)] }),
  rook: () => {
    const { body } = MAKERS.rook();
    return { body, detail: [orbit(0.29, 0.46, 0.4), ball(0.035, 0.285, 0.51, 0)] };
  },
  bishop: () => ({
    body: [lathe([...foot(0.31), [0.17, 0.25], [0.09, 0.42], [0.07, 0.58], ...collar(0.15, 0.62), [0.06, 0.66], [0, 0.66]]), ball(0.165, 0, 0.82, 0), lathe([[0.05, 0.96], [0.02, 1.06], [0, 1.1]])],
    detail: [orbit(0.27, 0.82, 0.55), ...star(0.09, 1.12)],
  }),
  queen: () => ({
    body: [lathe([...foot(0.34), [0.2, 0.26], [0.11, 0.44], [0.13, 0.58], [0.09, 0.72], ...collar(0.18, 0.76), [0.09, 0.8], [0.13, 0.88], [0.25, 1.02], [0.21, 1.02], [0.09, 0.93], [0, 0.93]])],
    detail: [orbit(0.31, 1.02, 0.3, 0.013), ...star(0.17, 1.13), ball(0.035, 0.305, 1.075, 0)],
  }),
  king: () => ({
    body: [
      lathe([...foot(0.35), [0.21, 0.27], [0.13, 0.46], [0.15, 0.6], [0.1, 0.76], ...collar(0.21, 0.81), [0.1, 0.85], [0, 0.85]]),
      ball(0.15, 0, 1, 0),
      new BoxGeometry(0.055, 0.24, 0.055).translate(0, 1.27, 0),
      new BoxGeometry(0.17, 0.055, 0.055).translate(0, 1.29, 0),
    ],
    detail: [orbit(0.25, 1, 0.35, 0.013), orbit(0.25, 1, -0.6, 0.013), orbit(0.25, 1, Math.PI / 2, 0.013)],
  }),
};

function lifted(body: BufferGeometry, height: number): BufferGeometry {
  const { position } = body.attributes;
  return body.setAttribute('lift', new BufferAttribute(Float32Array.from({ length: position.count }, (_, i) => Math.max(0, position.getY(i) / height)), 1));
}

const LINE = 0.026;
/** Push every point outwards. Points in the same place go the same way, so corners stay closed. */
function inflate(body: BufferGeometry): BufferGeometry {
  const plain = new BufferGeometry().setAttribute('position', body.attributes.position.clone());
  const shell = mergeVertices(plain, 1e-3);
  shell.computeVertexNormals();
  const { position, normal } = shell.attributes;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, position.getX(i) + normal.getX(i) * LINE, position.getY(i) + normal.getY(i) * LINE, position.getZ(i) + normal.getZ(i) * LINE);
  return shell;
}

const cache = new Map<string, PieceShape>();

/** Geometry for a role, made once and shared by every board. */
export function pieceShape(role: string, skin: Skin = 'classic'): PieceShape {
  const made = skin === 'atomic' ? ATOMIC : skin === 'cosmos' ? { ...MAKERS, ...COSMOS } : MAKERS;
  // The glass skins cast the classic figures.
  const key = `${made === MAKERS ? 'classic' : skin} ${role}`;
  let shape = cache.get(key);
  if (!shape) {
    const { body, detail } = made[role]();
    const merged = merge(body);
    merged.computeBoundingBox();
    const height = merged.boundingBox!.max.y;
    lifted(merged, height);
    shape = { body: merged, detail: detail ? merge(detail) : null, outline: skin === 'atomic' ? inflate(merged) : null, height };
    cache.set(key, shape);
  }
  return shape;
}

export const ringShape = () => new TorusGeometry(0.44, 0.035, 10, 40).rotateX(Math.PI / 2);
export const dotShape = () => new CylinderGeometry(0.15, 0.15, 0.02, 28);
