/** The daily goal on the home screen, and the note when it is reached. */
import { useEffect, useState } from 'preact/hooks';
import { addDays, addGame, addPuzzle, dayOf, goalById, GOALS, isDone, isRealGame, pickGoal, progressOf, readDaily, streakOf, type Daily } from '../lib/daily';
import { load, save } from '../lib/storage';

const DAILY_KEY = 'daily';
const DONE_EVENT = 'ply-daily-done';
const TOAST_MS = 5000;

const loadDaily = (): Daily => readDaily(load<unknown>(DAILY_KEY, null), dayOf(new Date()));
function change(how: (d: Daily) => Daily): Daily {
  const before = loadDaily();
  const after = how(before);
  if (after !== before) save(DAILY_KEY, after);
  if (isDone(after) && !isDone(before)) window.dispatchEvent(new CustomEvent(DONE_EVENT, { detail: streakOf(after) }));
  return after;
}

/** A puzzle was solved: a normal one, one in a rush, or one of your own mistakes. */
export const countPuzzle = () => void change(addPuzzle);
/** A game is over; `byRule` when nobody just gave up or agreed to stop. */
export const countGame = (id: string, plies: number, byRule: boolean) => void (isRealGame(plies, byRule) && change((d) => addGame(d, id)));

const inARow = (n: number) => (n === 1 ? 'Day 1 of a new streak.' : `${n} days in a row!`);

export function DailyToast() {
  const [streak, setStreak] = useState<number | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const onDone = (e: Event) => {
      setStreak((e as CustomEvent<number>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setStreak(null), TOAST_MS);
    };
    window.addEventListener(DONE_EVENT, onDone);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(DONE_EVENT, onDone);
    };
  }, []);
  return (
    <div class="daily-toast-spot" role="status">
      {streak !== null && (
        <div class="daily-toast">
          <Flame lit />
          <span>
            <strong>Daily goal done</strong>
            {inARow(streak)}
          </span>
        </div>
      )}
    </div>
  );
}

const Flame = ({ lit }: { lit: boolean }) => (
  <svg class={`flame ${lit ? 'lit' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12.5 2.500c.6 3.8 5.8 6.2 5.8 11.500a6.3 6.3 0 0 1-12.6 0c0-2.6 1.3-4.3 2.6-5.7.2 1.6.8 2.5 1.7 3 .1-3.3.7-6.3 2.5-8.800z" />
  </svg>
);

const R = 30;
const AROUND = 2 * Math.PI * R;

export function DailyCard({ onPuzzles, onGame }: { onPuzzles: () => void; onGame: () => void }) {
  const [d, setD] = useState(loadDaily);
  const [picking, setPicking] = useState(false);
  // The app may have stayed open since yesterday.
  useEffect(() => {
    const look = () => document.hidden || setD(loadDaily());
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);

  const goal = goalById(d.goal);
  const done = isDone(d);
  const streak = streakOf(d);
  const choose = (id: string) => {
    setD(change((x) => pickGoal(x, id)));
    setPicking(false);
  };

  if (!goal || picking) {
    return (
      <section class="daily daily-pick">
        <div class="daily-text">
          <h2>{goal ? 'Change your daily goal' : 'Set a daily goal'}</h2>
          <p class="muted">Something small you can do every day. Reach it to build a streak.</p>
          <div class="chips">
            {GOALS.map((g) => (
              <button key={g.id} type="button" class={`chip ${g === goal ? 'on' : ''}`} aria-pressed={g === goal} onClick={() => choose(g.id)}>
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </section>
    );
  }

  const parts = [
    goal.puzzles > 0 && `${Math.min(d.puzzles, goal.puzzles)} of ${goal.puzzles} puzzles`,
    goal.games > 0 && `${Math.min(d.games, goal.games)} of ${goal.games} game`,
  ].filter(Boolean);
  const wantsPuzzles = d.puzzles < goal.puzzles;
  const week = Array.from({ length: 7 }, (_, i) => addDays(d.day, i - 6));
  return (
    <section class={`daily ${done ? 'is-done' : ''}`}>
      <span class="daily-ring" role="img" aria-label={`${Math.round(progressOf(d) * 100)}% of today’s goal`}>
        <svg viewBox="0 0 72 72">
          <circle cx="36" cy="36" r={R} />
          <circle class="daily-arc" cx="36" cy="36" r={R} stroke-dasharray={`${AROUND * progressOf(d)} ${AROUND}`} />
        </svg>
        <Flame lit={done} />
      </span>
      <div class="daily-text">
        <h2>{done ? 'Goal done for today' : 'Daily goal'}</h2>
        <p class="muted">{done ? `${goal.label}. See you tomorrow!` : parts.join(' · ')}</p>
        <p class="daily-streak">
          {streak > 0 ? `${streak} day${streak === 1 ? '' : 's'} in a row` : 'Start a new streak today'}
          {d.best > streak && <span> · best {d.best}</span>}
        </p>
      </div>
      <div class="daily-week" role="img" aria-label={`${week.filter((x) => d.done.includes(x)).length} of the last 7 days done`}>
        {week.map((x) => (
          <span key={x} class={`${d.done.includes(x) ? 'done' : ''} ${x === d.day ? 'today' : ''}`}>
            <i />
            {new Date(`${x}T12:00:00Z`).toLocaleDateString(undefined, { weekday: 'narrow', timeZone: 'UTC' })}
          </span>
        ))}
      </div>
      <div class="daily-buttons">
        {!done && (
          <button type="button" class="btn btn-primary" onClick={wantsPuzzles ? onPuzzles : onGame}>
            {wantsPuzzles ? 'Solve puzzles' : 'Play a game'}
          </button>
        )}
        <button type="button" class="btn btn-ghost" onClick={() => setPicking(true)}>
          Change goal
        </button>
      </div>
    </section>
  );
}
