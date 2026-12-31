import { useEffect, useRef, useState } from 'preact/hooks';
import { EnginePool, type EngineFlavor, type RunHandle } from '../engine/pool';
import { cacheKey, getCached, putCached } from '../lib/cache';
import type { ParsedGame } from '../lib/pgn';
import type { PositionEval } from '../lib/types';

export type AnalysisStatus =
  | { phase: 'idle' }
  | { phase: 'loading-engine'; percent?: number }
  | { phase: 'analyzing'; workers: number }
  | { phase: 'done'; fromCache: boolean; seconds?: number }
  | { phase: 'error'; message: string };

let pool: EnginePool | null = null;

/** One pool for the whole session; replaced only when the engine build changes. */
function getPool(flavor: EngineFlavor): EnginePool {
  if (pool && pool.flavor.id !== flavor.id) {
    pool.terminate();
    pool = null;
  }
  return (pool ??= new EnginePool(flavor));
}

interface Watch {
  onStart?: (handle: RunHandle, workers: number) => void;
  onLoad?: (percent?: number) => void;
  onResult?: (index: number, result: PositionEval) => void;
}

/** Run every position of a game through the engine pool and cache the result. Rejects when aborted. */
export async function analyzeGame(game: ParsedGame, gameId: string, depth: number, flavor: EngineFlavor, signal: AbortSignal, watch: Watch): Promise<PositionEval[]> {
  const engines = getPool(flavor);
  await engines.start((p) => !signal.aborted && watch.onLoad?.(p.percent));
  signal.throwIfAborted();
  const results: PositionEval[] = new Array(game.fens.length);
  const indices = game.fens.map((_, i) => i).filter((i) => !(i === game.plies.length && game.finalTerminal));
  const handle = engines.run({ startFen: game.startFen, uciMoves: game.plies.map((p) => p.uci) }, indices, depth, (i, result) => {
    results[i] = result;
    watch.onResult?.(i, result);
  });
  watch.onStart?.(handle, engines.workerCount);
  signal.addEventListener('abort', handle.cancel);
  try {
    await handle.done;
  } finally {
    signal.removeEventListener('abort', handle.cancel);
  }
  signal.throwIfAborted();
  await putCached(cacheKey(gameId, flavor.id, depth), results);
  return results;
}

export function useAnalysis(game: ParsedGame | null, gameId: string, depth: number, flavor: EngineFlavor) {
  const [evals, setEvals] = useState<(PositionEval | undefined)[]>([]);
  const [status, setStatus] = useState<AnalysisStatus>({ phase: 'idle' });
  const run = useRef<RunHandle | null>(null);

  useEffect(() => {
    if (!game) return;
    const ctl = new AbortController();
    const { signal } = ctl;
    const buffer: (PositionEval | undefined)[] = new Array(game.fens.length);
    setEvals([]);

    (async () => {
      const cached = await getCached(cacheKey(gameId, flavor.id, depth));
      if (signal.aborted) return;
      if (cached && cached.length === game.fens.length) {
        setEvals(cached);
        setStatus({ phase: 'done', fromCache: true });
        return;
      }

      setStatus({ phase: 'loading-engine' });
      let started = 0;
      let frame = 0;
      const flush = () => {
        frame = 0;
        if (!signal.aborted) setEvals(buffer.slice());
      };
      await analyzeGame(game, gameId, depth, flavor, signal, {
        onLoad: (percent) => setStatus({ phase: 'loading-engine', percent }),
        onStart: (handle, workers) => {
          run.current = handle;
          started = performance.now();
          setStatus({ phase: 'analyzing', workers });
        },
        onResult: (i, result) => {
          buffer[i] = result;
          frame ||= requestAnimationFrame(flush);
        },
      });
      if (frame) cancelAnimationFrame(frame);
      flush();
      setStatus({ phase: 'done', fromCache: false, seconds: (performance.now() - started) / 1000 });
    })().catch((err: Error) => {
      if (!signal.aborted) setStatus({ phase: 'error', message: err.message });
    });

    return () => {
      ctl.abort();
      run.current = null;
    };
  }, [game, gameId, depth, flavor.id]);

  /** Bump positions the user is looking at to the front of the queue. */
  const prioritize = (indices: number[]) => run.current?.prioritize(indices);

  return { evals, status, prioritize };
}
