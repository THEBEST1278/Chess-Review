/**
 * Remembers that a live Lichess game is going on. Until it ends, Stockfish and reviews stay
 * shut in every Ply tab: getting help from an engine is cheating, even by accident.
 */
import { useEffect, useState } from 'preact/hooks';
import { load, save } from '../lib/storage';

const KEY = 'liveGame';
const EVENT = 'ply-live-game';
/** For the case that the page can't see the end of the game: the clocks will have run out by then. */
const MARGIN_MS = 60_000;

let here: { id: string; until: number } | null = null;

function read(): string | null {
  const g = here ?? load<{ id: string; until: number } | null>(KEY, null);
  return g && typeof g.id === 'string' && g.until > Date.now() ? g.id : null;
}
export const liveGameId = read;

export function markLive(id: string, clocksMs: number): void {
  here = { id, until: Date.now() + clocksMs + MARGIN_MS };
  save(KEY, here);
  window.dispatchEvent(new Event(EVENT));
}

export function clearLive(id: string): void {
  if (read() !== id) return;
  here = null;
  save(KEY, null);
  window.dispatchEvent(new Event(EVENT));
}

/** Id of the live game, kept up to date across tabs. */
export function useLiveGame(): string | null {
  const [id, setId] = useState(read);
  useEffect(() => {
    const update = (e?: Event) => {
      // Another tab started or ended the game.
      if (e?.type === 'storage') here = null;
      setId(read());
    };
    const timer = setInterval(update, 5000);
    window.addEventListener('storage', update);
    window.addEventListener(EVENT, update);
    return () => {
      clearInterval(timer);
      window.removeEventListener('storage', update);
      window.removeEventListener(EVENT, update);
    };
  }, []);
  return id;
}
