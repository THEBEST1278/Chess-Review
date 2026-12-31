/** Collects the mistakes and stats of the latest games of a player, one game after the other. */
import { ANALYSIS_PRESETS } from '../../config/classification';
import type { EngineFlavor } from '../../engine/pool';
import { cacheKey, getCached } from '../../lib/cache';
import type { SiteGame } from '../../lib/games';
import { mistakesOf } from '../../lib/mistakes';
import { detectBook, loadOpeningBook } from '../../lib/openings';
import { parseGame } from '../../lib/pgn';
import { buildReport } from '../../lib/review';
import { statOf } from '../../lib/stats';
import type { Site } from '../../lib/sites';
import type { PositionEval } from '../../lib/types';
import { sourceFromSite } from '../gameSource';
import { analyzeGame } from '../useAnalysis';
import { loadChecked, markChecked, saveMistakes, saveStat } from './progress';

const MAX_PAGES = 3;
/** Shorter games (aborted, or left at once) have nothing to learn from. */
const MIN_PLIES = 10;

export interface CheckProgress {
  game: number;
  games: number;
  /** Of the current game, 0..1. */
  part: number;
  found: number;
}

/** The newest games not looked at yet. */
async function freshGames(site: Site, username: string, count: number, signal: AbortSignal): Promise<SiteGame[]> {
  const checked = new Set(loadChecked());
  const games: SiteGame[] = [];
  let next = await site.start(username, signal);
  for (let page = 0; next && page < MAX_PAGES && games.length < count; page++) {
    const loaded = await next.load(signal);
    games.push(...loaded.games.filter((g) => !checked.has(g.url)));
    next = loaded.next;
  }
  return games.slice(0, count);
}

export async function checkGames(site: Site, username: string, count: number, flavor: EngineFlavor, signal: AbortSignal, onProgress: (p: CheckProgress) => void): Promise<{ games: number; found: number }> {
  const games = await freshGames(site, username, count, signal);
  const book = await loadOpeningBook();
  let found = 0;
  for (const [n, g] of games.entries()) {
    signal.throwIfAborted();
    const source = sourceFromSite(g, username);
    let game;
    try {
      game = parseGame(g.pgn);
    } catch {
      markChecked(source.id);
      continue;
    }
    if (source.userColor && game.plies.length >= MIN_PLIES) {
      const report = (part: number) => onProgress({ game: n + 1, games: games.length, part, found });
      report(0);
      // A review at any depth will do.
      let evals: PositionEval[] | null = null;
      for (const { depth } of Object.values(ANALYSIS_PRESETS).reverse()) evals ??= await getCached(cacheKey(source.id, flavor.id, depth));
      if (evals?.length !== game.fens.length) {
        let done = 0;
        const total = game.fens.length;
        evals = await analyzeGame(game, source.id, ANALYSIS_PRESETS.fast.depth, flavor, signal, { onResult: () => report(++done / total) });
      }
      signal.throwIfAborted();
      const mine = source.userColor === 'w' ? source.white : source.black;
      const rival = source.userColor === 'w' ? source.black : source.white;
      const info = { id: source.id, color: source.userColor, player: mine.name, rival: rival.name, at: g.endTime * 1000 };
      const bookInfo = detectBook(game, book);
      const review = buildReport(game, evals, bookInfo);
      const mistakes = mistakesOf(game, review, info, info.at);
      const stat = statOf(game, review, bookInfo.opening?.name, info);
      if (stat) saveStat(stat);
      saveMistakes(source.id, mistakes);
      found += mistakes.length;
    }
    markChecked(source.id);
  }
  return { games: games.length, found };
}
