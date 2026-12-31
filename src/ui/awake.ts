import { useEffect } from 'preact/hooks';

/** After this long without a move, the screen may turn off again. */
const PATIENCE_MS = 10 * 60_000;

/** Keeps the screen on during a game. `moves` changes with every move. Browsers that can't do it just carry on. */
export function useAwake(playing: boolean, moves: number): void {
  useEffect(() => {
    if (!playing || !navigator.wakeLock) return;
    let lock: WakeLockSentinel | null = null;
    let over = false;
    // The browser lets go whenever the page is hidden, so ask again on return.
    const ask = async () => {
      if (over || document.hidden || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (over) void got.release();
        else lock = got;
      } catch {
        /* low battery, for one */
      }
    };
    const stop = () => {
      over = true;
      void lock?.release().catch(() => undefined);
      document.removeEventListener('visibilitychange', ask);
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    const timer = setTimeout(stop, PATIENCE_MS);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [playing, moves]);
}
