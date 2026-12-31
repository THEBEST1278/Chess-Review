import { describe, expect, it } from 'vitest';
import { highlight, moveMs } from '../src/lib/clip';
import { buildPalette, GifWriter, lzw } from '../src/lib/gif';

/** A plain GIF reader, to see what others will see. */
function unlzw(data: number[]): number[] {
  const out: number[] = [];
  let [held, bits, width, i] = [0, 0, 9, 0];
  let table: number[][] = [];
  const reset = () => ((table = Array.from({ length: 258 }, (_, c) => [c])), (width = 9));
  let last: number[] | null = null;
  reset();
  for (;;) {
    while (bits < width) (held |= data[i++] << bits), (bits += 8);
    const code = held & ((1 << width) - 1);
    held >>>= width;
    bits -= width;
    if (code === 256) {
      reset();
      last = null;
    } else if (code === 257) return out;
    else {
      if (last && code > table.length) throw new Error(`bad code ${code}`);
      const entry: number[] = table[code] ?? [...last!, last![0]];
      for (const x of entry) out.push(x);
      if (last && table.length < 4096) table.push([...last, entry[0]]);
      if (table.length === 1 << width && width < 12) width++;
      last = entry;
    }
  }
}
function readGif(b: Uint8Array) {
  const u16 = (i: number) => b[i] | (b[i + 1] << 8);
  const [w, h] = [u16(6), u16(8)];
  const color = (c: number) => b[13 + c * 3] | (b[14 + c * 3] << 8) | (b[15 + c * 3] << 16);
  const screen = new Array<number>(w * h).fill(-1);
  const frames: { ms: number; pixels: number[]; area: number }[] = [];
  let i = 13 + 768;
  let [ms, clear] = [0, -1];
  while (b[i] !== 0x3b) {
    if (b[i] === 0x21) {
      if (b[i + 1] === 0xf9) (ms = u16(i + 4) * 10), (clear = b[i + 3] & 1 ? b[i + 6] : -1);
      i += 2;
    } else {
      const [x, y, fw, fh] = [1, 3, 5, 7].map((k) => u16(i + k));
      i += 11;
      const data: number[] = [];
      for (let j = i; b[j]; j += b[j] + 1) data.push(...b.subarray(j + 1, j + 1 + b[j]));
      unlzw(data).forEach((c, k) => c !== clear && (screen[(y + Math.floor(k / fw)) * w + x + (k % fw)] = color(c)));
      frames.push({ ms, pixels: [...screen], area: fw * fh });
    }
    while (b[i]) i += b[i] + 1;
    i++;
  }
  return { w, h, frames };
}

const noise = (n: number, colors: number, seed = 7) => Array.from({ length: n }, () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) % colors);

describe('the GIF encoder', () => {
  it.each([1, 2, 300, 60_000])('packs %i pixels so that they come out the same', (n) => {
    for (const pixels of [noise(n, 255), Array<number>(n).fill(3), noise(n, 3)]) expect(unlzw([...lzw(Uint8Array.from(pixels))])).toEqual(pixels);
  });
  it('shows every frame as it was, storing only what changed', () => {
    const colors = [0x0000ff, 0x00ff00, 0xff0000, 0xffffff];
    const first = Uint32Array.from(noise(40 * 30, 4), (c) => colors[c] | 0xff000000);
    const second = first.slice();
    second[5 * 40 + 7] = colors[(colors.indexOf(first[5 * 40 + 7] & 0xffffff) + 1) % 4] | 0xff000000;
    const gif = new GifWriter(40, 30, colors);
    gif.add(first, 500);
    gif.add(first, 250);
    gif.add(second, 100);
    const { w, h, frames } = readGif(gif.finish());
    expect([w, h, frames.map((f) => f.ms), frames.map((f) => f.area)]).toEqual([40, 30, [750, 100], [1200, 1]]);
    expect(frames[0].pixels).toEqual([...first].map((p) => p & 0xffffff));
    expect(frames[1].pixels).toEqual([...second].map((p) => p & 0xffffff));
  });
  it('keeps the exact colors it is asked to, and comes close for the rest', () => {
    const pixels = Uint32Array.from({ length: 5000 }, (_, i) => (i % 256) | (((i * 7) % 256) << 8) | (((i * 13) % 256) << 16));
    const palette = buildPalette(pixels, [0x123456, 0xabcdef], 255);
    expect(palette.slice(0, 2)).toEqual([0x123456, 0xabcdef]);
    expect(palette.length).toBeLessThanOrEqual(255);
    expect(palette.length).toBeGreaterThan(200);
    expect(buildPalette(Uint32Array.of(1, 2, 1), [2], 255)).toEqual([2, 1]);
  });
});

describe('the best moment', () => {
  const color = (i: number) => (i % 2 ? 'b' : 'w') as 'w' | 'b';
  const game = (n: number, special: Record<number, string>) => Array.from({ length: n }, (_, i) => ({ classification: special[i] ?? 'good' }) as never);
  it('is a brilliant move before a great one, and yours', () => {
    expect(highlight(60, game(60, { 20: 'brilliant', 40: 'great' }), color, 'w')).toEqual({ from: 16, to: 25, star: 21 });
    expect(highlight(60, game(60, { 21: 'brilliant', 40: 'great' }), color, 'w').star).toBe(41);
    expect(highlight(60, game(60, { 21: 'brilliant', 40: 'great' }), color).star).toBe(22);
    expect(highlight(3, game(3, { 0: 'great' }), color)).toEqual({ from: 0, to: 3, star: 1 });
  });
  it('is the ending when nothing stands out or there is no review', () => {
    expect(highlight(60, game(60, {}), color)).toEqual({ from: 50, to: 60 });
    expect(highlight(4, [], color, 'b')).toEqual({ from: 0, to: 4 });
  });
  it('goes faster through long games', () => {
    expect([moveMs(8), moveMs(90), moveMs(400)]).toEqual([1000, 500, 260]);
  });
});
