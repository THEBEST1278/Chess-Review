/** The glass and resin skins: what their pieces are made of, and the boards cast to match. All of it made in code. */
import { BoxGeometry, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, type Material } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export type GlassId = 'emerald' | 'ruby' | 'seaglass' | 'cosmos';

/** What a piece is cast from; `top` starts between the two heights in `split` (0 is the foot, 1 the tip). */
interface Resin {
  base: string;
  top: string;
  split: [number, number];
  /** How much light goes straight through. */
  clear: number;
  /** See-through without bending the light behind it: cheaper, and ghostly. */
  ghost?: number;
  rough?: number;
  /** Sparkles cast into it, up to a height. */
  glitter?: { color: string; amount: number; upTo: number };
  /** Light caught along the edges. */
  rim: { color: string; strength: number; spread?: number };
  /** How dark the glass gets where it curves away, which is what outlines a clear piece. */
  edge: number;
  /** Slits, eyes and rings. */
  detail: string;
  /** The details shine by themselves. */
  shining?: boolean;
}

export interface GlassSkin {
  light: string;
  dark: string;
  white: Resin;
  black: Resin;
  /** How far the board reaches from its middle, and how thick it is. */
  reach: number;
  depth: number;
  /** Letters and numbers on the border, and how high they lie. */
  letters: { color: string; at: number };
  /** Dark all over: dots for legal moves are light. */
  night?: boolean;
  /** Sparks of a fallen king. */
  sparks: [string, string];
  light3d: { sun: string; power: number; rim: string; room: number; fill: number };
  square: (c: CanvasRenderingContext2D, size: number, dark: boolean, random: () => number) => void;
  slab: () => Group;
}

// ---------- drawing the squares ----------

export function randomOf(seed: number): () => number {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)];

/** Soft blotches of color. */
function clouds(c: CanvasRenderingContext2D, size: number, colors: string[], n: number, alpha: number, random: () => number) {
  for (let i = 0; i < n; i++) {
    const [x, y, r] = [random() * size, random() * size, size * (0.12 + random() * 0.4)];
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const color = pick(colors, random);
    g.addColorStop(0, color);
    g.addColorStop(1, `${color}00`);
    c.globalAlpha = alpha * (0.4 + random() * 0.6);
    c.fillStyle = g;
    c.fillRect(0, 0, size, size);
  }
  c.globalAlpha = 1;
}

/** Wandering veins, as in poured resin. */
function veins(c: CanvasRenderingContext2D, size: number, colors: string[], n: number, alpha: number, random: () => number) {
  c.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    c.globalAlpha = alpha * (0.3 + random() * 0.7);
    c.strokeStyle = pick(colors, random);
    c.lineWidth = size * (0.004 + random() * 0.03);
    c.beginPath();
    c.moveTo(random() * size, random() * size);
    c.bezierCurveTo(random() * size, random() * size, random() * size, random() * size, random() * size, random() * size);
    c.stroke();
  }
  c.globalAlpha = 1;
}

function flakes(c: CanvasRenderingContext2D, size: number, colors: string[], n: number, big: number, random: () => number) {
  for (let i = 0; i < n; i++) {
    c.globalAlpha = 0.35 + random() * 0.65;
    c.fillStyle = pick(colors, random);
    const r = size * big * (0.3 + random());
    c.save();
    c.translate(random() * size, random() * size);
    c.rotate(random() * 3);
    c.fillRect(-r / 2, -r / 2, r, r * (0.5 + random() * 0.6));
    c.restore();
  }
  c.globalAlpha = 1;
}

function galaxy(c: CanvasRenderingContext2D, size: number, random: () => number) {
  const color = pick(['#ffb765', '#8fb4ff', '#d59bff'], random);
  c.save();
  c.translate(size / 2, size / 2);
  c.rotate(random() * 3);
  c.scale(1, 0.5);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, size * 0.34);
  g.addColorStop(0, '#fff6e0');
  g.addColorStop(0.16, color);
  g.addColorStop(1, `${color}00`);
  c.globalAlpha = 0.55;
  c.fillStyle = g;
  c.fillRect(-size / 2, -size, size, size * 2);
  for (let i = 0; i < 130; i++) {
    const t = random();
    const a = t * 7 + (i % 2) * Math.PI + random() * 0.35;
    c.globalAlpha = 0.75 * (1 - t);
    c.fillStyle = i % 3 ? color : '#ffffff';
    c.beginPath();
    c.arc(Math.cos(a) * t * size * 0.4, Math.sin(a) * t * size * 0.4, size * 0.006 * (1 + random()), 0, 7);
    c.fill();
  }
  c.restore();
  c.globalAlpha = 1;
}

const fill = (c: CanvasRenderingContext2D, size: number, color: string) => {
  c.fillStyle = color;
  c.fillRect(0, 0, size, size);
};

// ---------- the slab under the squares ----------

/** Smooth bumps that come out the same for the same place. */
const wave = (x: number, y: number, z: number) =>
  (Math.sin(x * 1.7 + z * 0.9 + 1.3) + Math.sin(z * 2.3 - x * 0.8 + y * 3.1 + 4.2) + Math.sin(x * 3.9 + y * 4.7 + 0.4) * 0.6 + Math.sin(z * 5.1 - y * 3.3 + 2.2) * 0.5) / 3.1;

interface Cast {
  depth: number;
  /** How rough the sides are, and how much the rim on top rises. */
  sides: number;
  rim: number;
  /** Flat facets, like hammered glass, instead of smooth waves. */
  facets?: boolean;
  color: string;
  glow: string;
}

function cast({ depth, sides, rim, facets, color, glow }: Cast): Mesh {
  const steps = facets ? 30 : 72;
  const box = new BoxGeometry(8.7, depth, 8.7, steps, facets ? 4 : 8, steps).translate(0, -depth / 2 - 0.002, 0);
  const p = box.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const out = Math.max(Math.abs(x), Math.abs(z));
    // Nothing moves under the squares.
    const edge = Math.max(0, Math.min(1, (out - 4.02) / 0.33));
    const n = facets ? Math.sin(x * 91.7 + y * 47.3 + z * 63.1) : wave(x, y, z);
    const push = 1 + (edge * n * sides) / 4.35;
    const top = y > -0.01;
    p.setXYZ(i, x * push, y + (top ? edge * (rim * (0.5 + 0.5 * wave(z, 1, x))) : edge * n * sides * 0.4), z * push);
  }
  let shape: BufferGeometry = box;
  if (!facets) {
    box.deleteAttribute('normal');
    box.deleteAttribute('uv');
    shape = mergeVertices(box, 1e-3);
    shape.computeVertexNormals();
  }
  const material = new MeshPhysicalMaterial({ color, emissive: glow, emissiveIntensity: 0.1, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, flatShading: !!facets, envMapIntensity: 1.1 });
  // Darker and lighter swirls inside.
  edgeLight(material, glow, 0.35, { color: 'diffuseColor.rgb *= 0.72 + 0.5 * (0.5 + 0.5 * sin(vSpot.x * 2.1 + sin(vSpot.z * 2.7) * 1.4 + vSpot.y * 5.0));' });
  const mesh = new Mesh(shape, material);
  mesh.receiveShadow = true;
  return mesh;
}

const slab = (...parts: Mesh[]) => {
  const all = new Group();
  all.add(...parts);
  return all;
};
/** A thin bar all the way around, `at` that far from the middle. */
function band(at: number, y: number, size: number, material: () => Material): Mesh[] {
  return [0, 1, 2, 3].map((i) => new Mesh(new BoxGeometry(2 * at + size, size * 0.6, size).translate(0, y, at).rotateY((i * Math.PI) / 2), material()));
}

// ---------- materials ----------

const FLOATS = (...n: number[]) => n.map((x) => x.toFixed(4)).join(', ');
const vec = (color: string) => `vec3(${FLOATS(...new Color(color).toArray())})`;

function edgeLight(material: MeshPhysicalMaterial, color: string, strength: number, more: { spread?: number; color?: string; shade?: string; light?: string } = {}) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float lift;\nvarying float vLift;\nvarying vec3 vSpot;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLift = lift;\nvSpot = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLift;\nvarying vec3 vSpot;\nfloat dice(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${more.color ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${more.shade ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float edgeOn = 1.0 - abs(dot(normalize(vViewPosition), normal));
        totalEmissiveRadiance += ${vec(color)} * pow(edgeOn, ${FLOATS(more.spread ?? 2.5)}) * ${FLOATS(strength)};
        ${more.light ?? ''}`);
  };
  // Without a key of its own, every one of these would share the first shader.
  const key = [more.spread, color, strength, more.color, more.shade, more.light].join();
  material.customProgramCacheKey = () => key;
}

function resin(r: Resin): Material[] {
  const body = new MeshPhysicalMaterial({
    color: '#ffffff',
    roughness: r.rough ?? 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    ior: 1.45,
    thickness: 0.35,
    transmission: r.clear,
    envMapIntensity: 1.3,
    ...(r.ghost !== undefined && { transparent: true, opacity: r.ghost }),
  });
  const g = r.glitter;
  edgeLight(body, r.rim.color, r.rim.strength, {
    spread: r.rim.spread,
    color: `diffuseColor.rgb = mix(${vec(r.base)}, ${vec(r.top)}, smoothstep(${FLOATS(...r.split)}, vLift));`,
    shade: `diffuseColor.rgb *= 1.0 - ${FLOATS(r.edge)} * pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 1.15);`,
    light: g && `
        vec3 grid = vSpot * 34.0;
        float roll = dice(floor(grid));
        float fleck = step(${FLOATS(1 - g.amount)}, roll) * smoothstep(0.55, 0.2, length(fract(grid) - 0.5)) * (1.0 - smoothstep(${FLOATS(g.upTo - 0.12, g.upTo)}, vLift));
        totalEmissiveRadiance += ${vec(g.color)} * fleck * (0.35 + 0.65 * fract(roll * 57.0));`,
  });
  const detail = r.shining ? new MeshBasicMaterial({ color: r.detail }) : new MeshPhysicalMaterial({ color: r.detail, roughness: 0.25, metalness: 0.4 });
  return [body, detail];
}

export const glassMaterials = (skin: GlassSkin) => ({ white: resin(skin.white), black: resin(skin.black) });

// ---------- the skins ----------

export const GLASS: Record<GlassId, GlassSkin> = {
  // Green resin poured rough, cream squares, amber pieces with clear heads.
  emerald: {
    light: '#e0c78d',
    dark: '#0f6b3a',
    white: { base: '#e87a1c', top: '#fff6e8', split: [0.42, 0.66], clear: 0.72, glitter: { color: '#ffc46b', amount: 0.3, upTo: 0.6 }, rim: { color: '#ffd9a0', strength: 0.45 }, edge: 0.6, detail: '#7a3a08' },
    black: { base: '#0c9a3e', top: '#19b552', split: [0.2, 1], clear: 0.62, rim: { color: '#8dffb0', strength: 0.5 }, edge: 0.5, detail: '#d9ffe2' },
    reach: 4.62,
    depth: 0.75,
    letters: { color: '#fff1cf', at: 0.075 },
    sparks: ['#7dffa8', '#ffb347'],
    light3d: { sun: '#fff0d4', power: 1.7, rim: '#ffe2a8', room: 0.5, fill: 0.3 },
    square(c, s, dark, random) {
      fill(c, s, dark ? this.dark : this.light);
      if (dark) {
        clouds(c, s, ['#04391f', '#1fa85a', '#0a5230'], 7, 0.75, random);
        veins(c, s, ['#5fe39a', '#02331b', '#2cc06f'], 7, 0.35, random);
      } else {
        clouds(c, s, ['#efdba6', '#c9a968', '#e6d09a'], 7, 0.5, random);
        flakes(c, s, ['#fff6d8', '#c9a862'], 70, 0.012, random);
      }
    },
    slab: () => slab(cast({ depth: 0.75, sides: 0.3, rim: 0.06, color: '#075a2b', glow: '#17c763' })),
  },
  // Red and silver glitter in a clear slab with gold leaf; clear pieces with golden heads.
  ruby: {
    light: '#989089',
    dark: '#8e0f22',
    white: { base: '#fff4ea', top: '#ffb52e', split: [0.45, 0.8], clear: 0.45, glitter: { color: '#ffd685', amount: 0.16, upTo: 0.8 }, rim: { color: '#fff3dc', strength: 0.55 }, edge: 0.7, detail: '#c98a1c' },
    black: { base: '#b00a22', top: '#d2142e', split: [0.2, 1], clear: 0.5, glitter: { color: '#ff6b6b', amount: 0.1, upTo: 1.2 }, rim: { color: '#ff9a9a', strength: 0.45 }, edge: 0.5, detail: '#ffd9a0' },
    reach: 4.4,
    depth: 0.5,
    letters: { color: '#4a1016', at: 0.012 },
    sparks: ['#ff5a6e', '#ffd35c'],
    light3d: { sun: '#ffe9cc', power: 1.6, rim: '#ffd9a0', room: 0.5, fill: 0.3 },
    square(c, s, dark, random) {
      fill(c, s, dark ? this.dark : this.light);
      clouds(c, s, dark ? ['#5c0412', '#b3172f'] : ['#b5ada7', '#777170'], 5, 0.6, random);
      flakes(c, s, dark ? ['#d93a50', '#4d020d', '#ff8b95', '#a30d24'] : ['#d8d2cc', '#6f6a68', '#b3a793', '#c0913a'], 420, 0.018, random);
    },
    slab: () => {
      const random = randomOf(11);
      const gold = new MeshPhysicalMaterial({ color: '#f2bb45', metalness: 0.9, roughness: 0.3, envMapIntensity: 1.8 });
      // Gold leaf scattered in the border.
      const leaf = Array.from({ length: 260 }, (_, i) => {
        const size = 0.03 + random() * 0.06;
        const along = (random() - 0.5) * 8.6;
        const out = 4.05 + random() * 0.26;
        return new Mesh(new BoxGeometry(size, 0.006, size * (0.5 + random())).rotateY(random() * 3).translate(along, 0.002, out).rotateY(((i % 4) * Math.PI) / 2), gold);
      });
      return slab(cast({ depth: 0.5, sides: 0.02, rim: 0, color: '#b3aaa2', glow: '#8a7a68' }), ...leaf);
    },
  },
  // Hammered sea glass; clear pieces on frosted feet.
  seaglass: {
    light: '#a2bfb7',
    dark: '#2f7867',
    white: { base: '#ffffff', top: '#e4f1f6', split: [0.12, 0.34], clear: 0.42, rough: 0.1, glitter: { color: '#ffffff', amount: 0.5, upTo: 0.2 }, rim: { color: '#ffffff', strength: 0.6 }, edge: 0.72, detail: '#7f9c97' },
    black: { base: '#057060', top: '#0f8a75', split: [0.1, 1], clear: 0.62, rim: { color: '#a8ffe9', strength: 0.45 }, edge: 0.5, detail: '#e3fff8' },
    reach: 4.45,
    depth: 0.7,
    letters: { color: '#e9fff8', at: 0.03 },
    sparks: ['#9dffe6', '#ffffff'],
    light3d: { sun: '#fffaf0', power: 1.6, rim: '#d6fff4', room: 0.5, fill: 0.3 },
    square(c, s, dark, random) {
      fill(c, s, dark ? this.dark : this.light);
      clouds(c, s, dark ? ['#20604f', '#479480'] : ['#b5d0c8', '#88aaa0'], 6, 0.6, random);
      veins(c, s, dark ? ['#8fd6c3', '#2a7362'] : ['#cfe5de', '#86a89d'], 5, 0.3, random);
    },
    slab: () => slab(cast({ depth: 0.7, sides: 0.1, rim: 0.02, facets: true, color: '#1f7f6c', glow: '#5fe0c4' })),
  },
  // Holograms over a slab of night sky.
  cosmos: {
    night: true,
    light: '#26346a',
    dark: '#0b0f24',
    white: { base: '#3a1a02', top: '#7d4508', split: [0, 1], clear: 0, ghost: 0.7, rim: { color: '#ffa52e', strength: 1.9, spread: 1.3 }, edge: 0, detail: '#ffe3ad', shining: true },
    black: { base: '#061a55', top: '#0f3a94', split: [0, 1], clear: 0, ghost: 0.7, rim: { color: '#3d94ff', strength: 1.9, spread: 1.3 }, edge: 0, detail: '#bfe0ff', shining: true },
    reach: 4.4,
    depth: 0.35,
    letters: { color: '#ffd9a0', at: 0.006 },
    sparks: ['#7db6ff', '#ffc76b'],
    light3d: { sun: '#cfdcff', power: 1.2, rim: '#ffb35c', room: 0.35, fill: 0.35 },
    square(c, s, dark, random) {
      fill(c, s, dark ? this.dark : this.light);
      clouds(c, s, dark ? ['#1a1f4a', '#05070f', '#2a1746'] : ['#4a5fae', '#25326a', '#5a3f8f'], 5, 0.6, random);
      flakes(c, s, ['#ffffff', '#a9c6ff', '#ffdcae'], 26, 0.008, random);
      if (random() < 0.22) galaxy(c, s, random);
      c.strokeStyle = '#6fa0ff';
      c.globalAlpha = 0.55;
      c.lineWidth = s * 0.016;
      c.strokeRect(0, 0, s, s);
      c.globalAlpha = 1;
    },
    slab: () =>
      slab(
        cast({ depth: 0.35, sides: 0, rim: 0, color: '#0a0e20', glow: '#24408f' }),
        ...band(4.34, 0, 0.035, () => new MeshBasicMaterial({ color: '#ffc067' })),
        ...band(4.03, 0, 0.025, () => new MeshBasicMaterial({ color: '#6fa8ff' })),
      ),
  },
};

export const glassOf = (skin: string): GlassSkin | undefined => (GLASS as Record<string, GlassSkin | undefined>)[skin];
