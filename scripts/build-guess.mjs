// Rates every sensible move at each guess in the famous games (data/guess/ratings.json), with the bundled Stockfish:
//   node scripts/build-guess.mjs [ids...]
// Where it seems to beat the move of the game, it looks again for longer. Only that part, for all games: --disputed
// Only needed after changing src/config/famousGames.ts; the result is committed. Takes several minutes.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';
import { FAMOUS_GAMES } from '../src/config/famousGames.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'data', 'guess', 'ratings.json');
const DEPTH = 14;
const MAX_MS = 9_000;
const WORKERS = 3;
/** Moves that lose more than this many points of the chance to win are left out: a miss is a miss. */
const KEEP = 15;
/** Disputed: something looks this much better than the move of the game. Then the best few get a long look. */
const DISPUTED = 4;
const LONG_LOOK = 'depth 30 movetime 50000';
const LONG_LOOK_MOVES = 8;

const engineFile = join(dirname(createRequire(import.meta.url).resolve('stockfish/package.json')), 'bin', 'stockfish-19-lite-single.js');
const win = (cp) => 100 / (1 + Math.exp(-0.00368208 * cp));

function engine() {
  const p = spawn(process.execPath, [engineFile], { stdio: ['pipe', 'pipe', 'inherit'] });
  const send = (s) => p.stdin.write(s + '\n');
  let onLine = () => {};
  createInterface({ input: p.stdout }).on('line', (l) => onLine(l));
  send('uci');
  send('setoption name MultiPV value 250');
  send('setoption name Hash value 64');
  return {
    quit: () => p.kill(),
    rate: (fen, go = `depth ${DEPTH} movetime ${MAX_MS}`) =>
      new Promise((done) => {
        const cps = {};
        onLine = (l) => {
          const m = /\bscore (cp|mate) (-?\d+)(?! \w*bound).* pv (\w+)/.exec(l);
          if (m) cps[m[3]] = m[1] === 'cp' ? +m[2] : +m[2] > 0 ? 10_000 - +m[2] : -10_000 - +m[2];
          if (l.startsWith('bestmove')) done(cps);
        };
        send('ucinewgame');
        send(`position fen ${fen}`);
        send(`go ${go}`);
      }),
  };
}

const jobs = [];
const again = process.argv.includes('--disputed');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const g of FAMOUS_GAMES) {
  if (only.length && !only.includes(g.id)) continue;
  const chess = new Chess();
  g.moves.split(' ').forEach((san, i) => {
    const fen = chess.fen();
    const move = chess.move(san);
    const number = (i >> 1) + 1;
    if (move.color === g.you && number >= g.from && number <= g.to) jobs.push({ id: g.id, i, fen, uci: move.lan });
  });
}
const result = (again || only.length) && existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
const rowOf = (cps, uci) => {
  if (!(uci in cps)) throw new Error(`No rating for ${uci}`);
  return Object.entries(cps)
    .filter(([, cp]) => win(cp) >= win(cps[uci]) - KEEP)
    .sort((a, b) => b[1] - a[1])
    .flat()
    .join(' ');
};
const read = (row) => Object.fromEntries((row.match(/\S+ \S+/g) ?? []).map((x) => x.split(' ')).map(([uci, cp]) => [uci, +cp]));

async function each(list, work) {
  let next = 0;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      const e = engine();
      while (next < list.length) {
        const n = next++;
        await work(e, list[n]);
        console.log(`${n + 1}/${list.length} ${list[n].id} ${list[n].uci}: ${list[n].row.slice(0, 60)}`);
      }
      e.quit();
    }),
  );
}

if (again) {
  const count = {};
  for (const job of jobs) job.row = result[job.id][(count[job.id] = (count[job.id] ?? -1) + 1)];
} else
  await each(jobs, async (e, job) => {
    job.row = rowOf(await e.rate(job.fen), job.uci);
  });
const disputed = jobs.filter((job) => win(+job.row.split(' ')[1]) - win(read(job.row)[job.uci]) > DISPUTED);
console.log(`${disputed.length} disputed`);
await each(disputed, async (e, job) => {
  const top = Object.keys(read(job.row)).slice(0, LONG_LOOK_MOVES);
  job.row = rowOf(await e.rate(job.fen, `${LONG_LOOK} searchmoves ${[...new Set([job.uci, ...top])].join(' ')}`), job.uci);
});
for (const { id } of jobs) result[id] = [];
for (const job of jobs) result[job.id].push(job.row);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(Object.fromEntries(FAMOUS_GAMES.map((g) => [g.id, result[g.id] ?? []])), null, 1) + '\n');
