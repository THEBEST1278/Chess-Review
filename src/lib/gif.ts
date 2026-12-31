/** A small GIF encoder: one palette for the whole animation, and frames that hold only what changed. */

/** Colors as 0xBBGGRR, the way a little-endian Uint32Array sees canvas pixels (without the alpha). */
export type Rgb = number;
const RGB = 0xffffff;
const channel = (c: Rgb, k: number) => (c >> (8 * k)) & 255;

/** At most `size` colors for these pixels: the `fixed` ones exactly, the rest by median cut. */
export function buildPalette(pixels: Uint32Array, fixed: Rgb[], size: number): Rgb[] {
  const palette = [...new Set(fixed)];
  const counts = new Map<Rgb, number>();
  for (const p of pixels) counts.set(p & RGB, (counts.get(p & RGB) ?? 0) + 1);
  for (const c of palette) counts.delete(c);
  // The square root keeps rare but visible shades (a crown's highlight) from drowning in the common ones.
  const colors = [...counts].map(([c, n]) => ({ c, n: Math.sqrt(n) }));
  const room = size - palette.length;
  if (colors.length <= room) return [...palette, ...colors.map((x) => x.c)];

  const box = (list: typeof colors) => {
    let axis = 0;
    let spread = -1;
    for (let k = 0; k < 3; k++) {
      let [min, max] = [255, 0];
      for (const { c } of list) (min = Math.min(min, channel(c, k))), (max = Math.max(max, channel(c, k)));
      if (max - min > spread) (axis = k), (spread = max - min);
    }
    return { list, axis, spread, weight: spread * list.reduce((n, x) => n + x.n, 0) };
  };
  const boxes = [box(colors)];
  while (boxes.length < room) {
    const widest = boxes.reduce((a, b) => (b.weight > a.weight ? b : a));
    if (widest.spread <= 0) break;
    const { list, axis } = widest;
    list.sort((a, b) => channel(a.c, axis) - channel(b.c, axis));
    const half = list.reduce((n, x) => n + x.n, 0) / 2;
    let cut = 0;
    for (let sum = 0; cut < list.length - 1 && sum < half; cut++) sum += list[cut].n;
    boxes.splice(boxes.indexOf(widest), 1, box(list.slice(0, cut)), box(list.slice(cut)));
  }
  for (const { list } of boxes) {
    const total = list.reduce((n, x) => n + x.n, 0);
    const mean = (k: number) => Math.round(list.reduce((n, x) => n + channel(x.c, k) * x.n, 0) / total);
    palette.push(mean(0) | (mean(1) << 8) | (mean(2) << 16));
  }
  return palette;
}

/** GIF's flavor of LZW, for 8-bit pixels. */
export function lzw(pixels: Uint8Array): Uint8Array {
  const CLEAR = 256;
  const END = 257;
  let out = new Uint8Array(1024);
  let size = 0;
  let bits = 0;
  let held = 0;
  let width = 9;
  let next = END + 1;
  const table = new Map<number, number>();
  const emit = (code: number) => {
    held |= code << bits;
    bits += width;
    while (bits >= 8) {
      if (size === out.length) {
        const more = new Uint8Array(size * 2);
        more.set(out);
        out = more;
      }
      out[size++] = held & 255;
      held >>>= 8;
      bits -= 8;
    }
  };
  emit(CLEAR);
  let code = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const key = (code << 8) | pixels[i];
    const known = table.get(key);
    if (known !== undefined) {
      code = known;
      continue;
    }
    emit(code);
    code = pixels[i];
    if (next === 4096) {
      emit(CLEAR);
      table.clear();
      width = 9;
      next = END + 1;
    } else {
      table.set(key, next);
      if (next++ === 1 << width) width++;
    }
  }
  emit(code);
  emit(END);
  if (bits) (width = 8 - bits), emit(0);
  return out.slice(0, size);
}

export class GifWriter {
  /** The last palette entry means "as it was". */
  static readonly COLORS = 255;
  private readonly parts: Uint8Array[] = [];
  private readonly nearest = new Map<Rgb, number>();
  private seen: Uint32Array | null = null;
  private readonly shown: Uint8Array;
  /** The delay of the last frame, so that it can still grow. */
  private delay: Uint8Array | null = null;

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly palette: Rgb[],
  ) {
    this.shown = new Uint8Array(width * height);
    const colors = new Uint8Array(768);
    palette.forEach((c, i) => colors.set([channel(c, 0), channel(c, 1), channel(c, 2)], i * 3));
    this.push([...'GIF89a'].map((c) => c.charCodeAt(0)));
    this.push([width & 255, width >> 8, height & 255, height >> 8, 0xf7, 0, 0]);
    this.push(colors);
    this.push([0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map((c) => c.charCodeAt(0)), 3, 1, 0, 0, 0]); // forever
  }

  private push(bytes: ArrayLike<number>): Uint8Array {
    const part = Uint8Array.from(bytes);
    this.parts.push(part);
    return part;
  }

  private colorOf(c: Rgb): number {
    const known = this.nearest.get(c);
    if (known !== undefined) return known;
    let best = 0;
    let least = Infinity;
    this.palette.forEach((p, i) => {
      const [r, g, b] = [0, 1, 2].map((k) => channel(c, k) - channel(p, k));
      const d = 3 * r * r + 5 * g * g + 2 * b * b;
      if (d < least) (least = d), (best = i);
    });
    this.nearest.set(c, best);
    return best;
  }

  /** The whole picture as it should look now. */
  add(pixels: Uint32Array, ms: number): void {
    const { width, height, seen, shown } = this;
    const wait = Math.max(2, Math.round(ms / 10));
    const next = shown.slice();
    let [left, top, right, bottom] = [width, height, -1, -1];
    for (let y = 0, i = 0; y < height; y++)
      for (let x = 0; x < width; x++, i++) {
        if (seen && seen[i] === pixels[i]) continue;
        next[i] = this.colorOf(pixels[i] & RGB);
        if (seen && next[i] === shown[i]) continue;
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    this.seen = pixels.slice();
    if (right < 0) {
      const now = this.delay![0] + this.delay![1] * 256 + wait;
      this.delay!.set([now & 255, now >> 8]);
      return;
    }
    const [w, h] = [right - left + 1, bottom - top + 1];
    const part = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y + top) * width + x + left;
        part[y * w + x] = seen && next[i] === shown[i] ? GifWriter.COLORS : next[i];
      }
    shown.set(next);
    this.delay = null;
    this.push([0x21, 0xf9, 4, seen ? 5 : 4]); // leave the last frame in place
    this.delay = this.push([wait & 255, wait >> 8]);
    this.push([GifWriter.COLORS, 0]);
    this.push([0x2c, left & 255, left >> 8, top & 255, top >> 8, w & 255, w >> 8, h & 255, h >> 8, 0, 8]);
    const data = lzw(part);
    for (let i = 0; i < data.length; i += 255) {
      const block = data.subarray(i, i + 255);
      this.push([block.length]);
      this.parts.push(block);
    }
    this.push([0]);
  }

  finish(): Uint8Array<ArrayBuffer> {
    this.push([0x3b]);
    const all = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of this.parts) all.set(p, at), (at += p.length);
    return all;
  }
}
