/** Draws a game on a canvas, in the look of your flat board, and makes a GIF of it. */
import { moveMs, type Clip } from '../lib/clip';
import { buildPalette, GifWriter, type Rgb } from '../lib/gif';
import type { Ply } from '../lib/pgn';
import type { Classification, Color } from '../lib/types';
import { boardColors, type BoardPrefs } from './boardPrefs';
import { CLASS_COLORS, withAlpha } from './theme';

export interface GifGame {
  startFen: string;
  plies: Ply[];
  names: Record<Color, string>;
  /** "1–0", for the end; empty if the game isn't over. */
  score: string;
}

const SQ = 72;
const BAR = 52;
const SIZE = SQ * 8;
const HEIGHT = SIZE + BAR * 2;
const BG = '#14171c';
const INK = '#f1f3f6';
const DIM = '#8f97a3';
const GOLD = '#e2b55a';
const LAST_MOVE = 'rgba(255, 214, 102, 0.35)';
const GLYPH: Partial<Record<Classification, string>> = { brilliant: '!!', great: '!' };
/** Pieces glide in short clips; in a whole game that would only make the file big. */
const GLIDE_UP_TO = 24;
const GLIDE = [0.3, 0.7];
const GLIDE_MS = 50;
const LAST_MS = 3000;

type Pieces = Map<string, HTMLCanvasElement>;

async function loadPieces(set: string): Promise<Pieces> {
  const entries = await Promise.all(
    [...'wb'].flatMap((c) =>
      [...'KQRBNP'].map(async (r): Promise<[string, HTMLCanvasElement]> => {
        const img = new Image();
        img.src = `pieces/${set}/${c}${r}.svg`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = SQ;
        canvas.getContext('2d')!.drawImage(img, 0, 0, SQ, SQ);
        return [c === 'w' ? r : r.toLowerCase(), canvas];
      }),
    ),
  );
  return new Map(entries);
}

interface Picture {
  fen: string;
  last?: Ply;
  /** How far the piece of `last` has come (1: arrived). */
  progress?: number;
  star?: Classification;
  label: string;
  score: string;
}

export async function makeGif(game: GifGame, clip: Clip, starClass: Classification | undefined, orientation: 'white' | 'black', prefs: BoardPrefs, signal: AbortSignal, onProgress: (share: number) => void): Promise<Blob> {
  const pieces = await loadPieces(prefs.pieces);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = HEIGHT;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const font = getComputedStyle(document.body).fontFamily;
  await Promise.all([document.fonts?.load(`800 20px ${font}`), document.fonts?.load(`600 18px ${font}`)]).catch(() => undefined);
  const { light, dark } = boardColors(prefs);
  const white = orientation === 'white';

  const place = (square: string): [number, number] => {
    const [file, rank] = [square.charCodeAt(0) - 97, Number(square[1]) - 1];
    return [(white ? file : 7 - file) * SQ, BAR + (white ? 7 - rank : rank) * SQ];
  };
  const isLight = (square: string) => (square.charCodeAt(0) + Number(square[1])) % 2 === 1;

  const text = (s: string, x: number, y: number, color: string, weight: number, size: number, align: CanvasTextAlign = 'left', room = SIZE) => {
    g.font = `${weight} ${size}px ${font}`;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillStyle = color;
    let shown = s;
    while (shown.length > 1 && g.measureText(shown).width > room) shown = `${shown.replace(/…$/, '').slice(0, -1)}…`;
    g.fillText(shown, x, y);
  };
  const bar = (c: Color, y: number, right: string, rightColor: string) => {
    g.fillStyle = BG;
    g.fillRect(0, y, SIZE, BAR);
    g.fillStyle = c === 'w' ? '#ffffff' : '#30363f';
    g.strokeStyle = DIM;
    g.lineWidth = 1.5;
    g.beginPath();
    g.roundRect(16, y + BAR / 2 - 9, 18, 18, 5);
    g.fill();
    g.stroke();
    text(game.names[c], 46, y + BAR / 2 + 1, INK, 800, 21, 'left', SIZE - 200);
    text(right, SIZE - 16, y + BAR / 2 + 1, rightColor, 800, 20, 'right');
  };

  const draw = ({ fen, last, progress = 1, star, label, score }: Picture) => {
    const moving = last && progress < 1 ? last : null;
    const [rows, turn] = (moving ? moving.fenBefore : fen).split(' ');
    const mated = !moving && !!last?.san.endsWith('#');
    const check = !moving && !!last && /[+#]$/.test(last.san);
    for (const f of 'abcdefgh')
      for (const r of '12345678') {
        const [x, y] = place(f + r);
        g.fillStyle = isLight(f + r) ? light : dark;
        g.fillRect(x, y, SQ, SQ);
        if (last && (last.from === f + r || last.to === f + r) && (star || prefs.highlightLastMove)) {
          g.fillStyle = star && !moving ? withAlpha(CLASS_COLORS[star], 0.42) : LAST_MOVE;
          g.fillRect(x, y, SQ, SQ);
        }
        if (!prefs.coordinates) continue;
        const ink = isLight(f + r) ? dark : light;
        if (x === 0) text(r, 4, y + 10, ink, 800, 12);
        if (y === BAR + 7 * SQ) text(f, x + SQ - 4, y + SQ - 9, ink, 800, 12, 'right');
      }
    rows.split('/').forEach((row, i) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) {
          file += Number(ch);
          continue;
        }
        const square = 'abcdefgh'[file++] + (8 - i);
        if (moving?.from === square) continue;
        const [x, y] = place(square);
        const king = ch === (turn === 'w' ? 'K' : 'k');
        if (king && check) {
          const glow = g.createRadialGradient(x + SQ / 2, y + SQ / 2, 0, x + SQ / 2, y + SQ / 2, SQ * 0.56);
          glow.addColorStop(0, 'rgba(255, 40, 40, 0.95)');
          glow.addColorStop(0.35, 'rgba(230, 30, 30, 0.75)');
          glow.addColorStop(1, 'rgba(169, 0, 0, 0)');
          g.fillStyle = glow;
          g.fillRect(x, y, SQ, SQ);
        }
        if (king && mated) {
          g.save();
          g.translate(x + SQ / 2, y + SQ / 2);
          g.rotate(Math.PI / 2);
          g.drawImage(pieces.get(ch)!, -SQ / 2, -SQ / 2);
          g.restore();
        } else g.drawImage(pieces.get(ch)!, x, y);
      }
    });
    if (moving) {
      const [x0, y0] = place(moving.from);
      const [x1, y1] = place(moving.to);
      const letter = moving.color === 'w' ? moving.piece.toUpperCase() : moving.piece;
      g.drawImage(pieces.get(letter)!, Math.round(x0 + (x1 - x0) * progress), Math.round(y0 + (y1 - y0) * progress));
    }
    if (star && last && !moving) {
      const [x, y] = place(last.to);
      const cx = Math.min(SIZE - 17, x + SQ - 6);
      const cy = Math.max(BAR + 17, y + 8);
      g.fillStyle = CLASS_COLORS[star];
      g.beginPath();
      g.arc(cx, cy, 16, 0, Math.PI * 2);
      g.fill();
      text(GLYPH[star] ?? '★', cx, cy + 1, '#ffffff', 800, 18, 'center');
    }
    bar(white ? 'b' : 'w', 0, score, GOLD);
    bar(white ? 'w' : 'b', BAR + SIZE, label, star && !moving ? CLASS_COLORS[star] : DIM);
  };
  const pixels = () => new Uint32Array(g.getImageData(0, 0, SIZE, HEIGHT).data.buffer);

  // Every color that can turn up: all pieces, on every kind of square.
  const tints = [null, LAST_MOVE, ...(starClass ? [withAlpha(CLASS_COLORS[starClass], 0.42)] : [])];
  const samples: Uint32Array[] = [];
  const fixed: Rgb[] = [];
  const exact = (color: string, over?: string) => {
    for (const c of over ? [over, color] : [color]) (g.fillStyle = c), g.fillRect(0, 0, 1, 1);
    fixed.push(new Uint32Array(g.getImageData(0, 0, 1, 1).data.buffer)[0] & 0xffffff);
  };
  for (const c of [BG, INK, DIM, GOLD, '#ffffff', ...(starClass ? [CLASS_COLORS[starClass]] : [])]) exact(c);
  for (const square of [light, dark])
    for (const tint of tints) {
      exact(tint ?? square, square);
      g.fillStyle = square;
      g.fillRect(0, 0, SIZE, HEIGHT);
      if (tint) (g.fillStyle = tint), g.fillRect(0, 0, SIZE, HEIGHT);
      [...pieces.values()].forEach((p, i) => g.drawImage(p, (i % 8) * SQ, Math.floor(i / 8) * SQ));
      samples.push(new Uint32Array(g.getImageData(0, 0, SIZE, SQ * 2).data.buffer));
    }
  const plies = game.plies.slice(clip.from, clip.to);
  // Check glows and the badge, as they really come up.
  const glowing = plies.find((p) => /[+#]$/.test(p.san));
  for (const p of [glowing, clip.star ? game.plies[clip.star - 1] : undefined]) {
    if (!p) continue;
    draw({ fen: p.fenAfter, last: p, star: p === glowing ? undefined : starClass, label: p.san, score: game.score });
    samples.push(pixels());
  }
  const all = new Uint32Array(samples.reduce((n, s) => n + s.length, 0));
  let at = 0;
  for (const s of samples) all.set(s, at), (at += s.length);
  const gif = new GifWriter(SIZE, HEIGHT, buildPalette(all, fixed, GifWriter.COLORS));

  const ms = moveMs(plies.length);
  const glide = plies.length <= GLIDE_UP_TO && prefs.animation !== 'off';
  const before = game.plies[clip.from - 1];
  const nameOf = (p: Ply) => `${p.moveNumber}${p.color === 'w' ? '.' : '...'} ${p.san}`;
  const ends = clip.to === game.plies.length;
  draw({ fen: before?.fenAfter ?? game.startFen, last: before, label: before ? nameOf(before) : '', score: '' });
  gif.add(pixels(), plies.length ? ms : LAST_MS);
  for (let i = 0; i < plies.length; i++) {
    const p = plies[i];
    const star = clip.star === clip.from + i + 1 ? starClass : undefined;
    const picture = { fen: p.fenAfter, last: p, star, label: nameOf(p), score: '' };
    if (glide)
      for (const progress of GLIDE) {
        draw({ ...picture, progress });
        gif.add(pixels(), GLIDE_MS);
      }
    const final = i === plies.length - 1;
    draw({ ...picture, score: final && ends ? game.score : '' });
    gif.add(pixels(), final ? LAST_MS : star ? ms * 2 : ms);
    // Let the page breathe, and stop when nobody is waiting for it anymore.
    if (i % 4 === 3) await new Promise((r) => setTimeout(r));
    signal.throwIfAborted();
    onProgress((i + 1) / plies.length);
  }
  return new Blob([gif.finish()], { type: 'image/gif' });
}
