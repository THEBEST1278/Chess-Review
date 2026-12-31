/** Clocks for games on this device: they only run while the game is on screen. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { CLOCKS, readClock, type GameClock } from '../lib/clock';
import { clockText } from '../lib/online';
import { load } from '../lib/storage';
import type { Color } from '../lib/types';
import { play } from './sounds';

/** Minutes picked last. */
export const CLOCK_KEY = 'clockMinutes';
export const loadMinutes = (): number => {
  const m = load<number>(CLOCK_KEY, 0);
  return CLOCKS.includes(m) ? m : 0;
};

const TICK_MS = 100;
const HURRY_S = 10;

interface Options {
  /** Whose time runs; null when nobody's does. */
  running: Color | null;
  /** Whose last seconds can be heard. */
  audible: (c: Color) => boolean;
  onFlag: (c: Color) => void;
  /** Now and then, to be saved. */
  onSave: () => void;
}

/** `current` is always up to date; the component renders again ten times a second while a clock runs. */
export function useGameClock(saved: GameClock | undefined, options: Options): { current: GameClock | undefined } {
  const clock = useRef(readClock(saved));
  const [, tick] = useState(0);
  const [away, setAway] = useState(document.hidden);
  const latest = useRef(options);
  latest.current = options;
  const { running } = options;

  useEffect(() => {
    const look = () => {
      setAway(document.hidden);
      if (document.hidden && clock.current) latest.current.onSave();
    };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  useEffect(() => {
    const c = clock.current;
    if (!c || !running || away) return;
    let last = performance.now();
    let second = Math.ceil(c.left[running] / 1000);
    const spend = () => {
      const now = performance.now();
      c.left[running] = Math.max(0, c.left[running] - (now - last));
      last = now;
    };
    const timer = setInterval(() => {
      spend();
      const s = Math.ceil(c.left[running] / 1000);
      if (s < second) {
        second = s;
        if (s > 0) latest.current.onSave();
        if (s > 0 && s <= HURRY_S && latest.current.audible(running)) play('tick');
      }
      if (c.left[running] <= 0) {
        clearInterval(timer);
        latest.current.onFlag(running);
      }
      tick((n) => n + 1);
    }, TICK_MS);
    return () => {
      clearInterval(timer);
      spend();
    };
  }, [running, away]);

  return clock;
}

export function ClockFace({ clock, color, running }: { clock: GameClock | undefined; color: Color; running: Color | null }) {
  if (!clock) return null;
  const ms = clock.left[color];
  return (
    <span class={`game-clock ${running === color ? 'running' : ''} ${ms < 20_000 ? 'low' : ''}`} role="timer">
      {clockText(ms)}
    </span>
  );
}

export function ClockPick({ minutes, onPick }: { minutes: number; onPick: (m: number) => void }) {
  return (
    <div class="setup-row">
      <span class="setup-label">Clock</span>
      <div class="seg" role="radiogroup" aria-label="Time for each side">
        {CLOCKS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === minutes} class={m === minutes ? 'on' : ''} onClick={() => onPick(m)}>
            {m ? `${m} min` : 'No clock'}
          </button>
        ))}
      </div>
    </div>
  );
}
