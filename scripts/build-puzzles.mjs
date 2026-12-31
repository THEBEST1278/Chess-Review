// Picks the bundled puzzles (data/puzzles/puzzles.json) from the Lichess puzzle database (CC0):
//   curl -O https://database.lichess.org/lichess_db_puzzle.csv.zst
//   zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-puzzles.mjs
// Only needed to change the selection; the result is committed.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'data', 'puzzles', 'puzzles.json');
const [themeBlock] = readFileSync(join(root, 'src', 'config', 'puzzles.ts'), 'utf8').split('];');
const themes = [...themeBlock.matchAll(/\['(\w+)', '/g)].map((m) => m[1]);

/** For each theme, this many from every 200 points of rating. */
const PER_BUCKET = 28;
const good = (rating, deviation, popularity, plays) => rating >= 400 && rating < 2800 && deviation <= 90 && popularity >= 90 && plays >= 500;

const buckets = new Map();
let rows = 0;
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!rows++) continue;
  const [id, fen, moves, rating, deviation, popularity, plays, tags] = line.split(',');
  if (!good(+rating, +deviation, +popularity, +plays) || moves.split(' ').length > 10) continue;
  const own = tags.split(' ').map((t) => themes.indexOf(t)).filter((t) => t >= 0);
  if (!own.length) continue;
  const order = createHash('md5').update(id).digest('hex'); // a shuffle that always comes out the same
  for (const t of own) {
    const key = `${t}/${Math.floor(+rating / 200)}`;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    if (list.length === PER_BUCKET && order > list[PER_BUCKET - 1].order) continue;
    list.push({ order, id, row: [id, fen, moves, rating, own.sort((a, b) => a - b).join()].join('|') });
    list.sort((a, b) => (a.order < b.order ? -1 : 1));
    list.length = Math.min(list.length, PER_BUCKET);
  }
}
if (!buckets.size) throw new Error('No puzzles came in. Pipe the database in, as shown at the top of this file.');
const picked = new Map([...buckets.values()].flat().map((p) => [p.id, p]));
const puzzles = [...picked.values()].sort((a, b) => (a.order < b.order ? -1 : 1)).map((p) => p.row);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ themes, puzzles }).replaceAll('","', '",\n"') + '\n');
console.log(`${rows - 1} puzzles read, ${puzzles.length} picked`);
