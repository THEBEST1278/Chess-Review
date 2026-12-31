import { ENDGAMES } from '../../config/endgames';
import { PUZZLE_THEMES } from '../../config/puzzles';
import type { EngineFlavor } from '../../engine/pool';
import { allLines, type DrillLine } from '../../lib/drill';
import { load, save } from '../../lib/storage';
import { Drill } from './Drill';
import { EndgamePractice } from './EndgamePractice';
import { loadOwnLines } from './progress';
import { Puzzles } from './Puzzles';

/** What is being practiced. Saved, so a refresh carries on with it. */
export type TrainSession = { kind: 'puzzles'; theme: string } | { kind: 'drill'; keys: string[] } | { kind: 'endgame'; id: string };

const SESSION_KEY = 'trainSession';
export const saveSession = (s: TrainSession) => save(SESSION_KEY, s);

const drillLines = (keys: string[]): DrillLine[] => {
  const all = allLines(loadOwnLines());
  return keys.flatMap((k) => all.find((l) => l.key === k) ?? []);
};

export function savedSession(): TrainSession | null {
  const s = load<TrainSession | null>(SESSION_KEY, null);
  if (s?.kind === 'puzzles') return s.theme === 'mixed' || s.theme === 'missed' || PUZZLE_THEMES.some(([id]) => id === s.theme) ? s : null;
  if (s?.kind === 'drill') return Array.isArray(s.keys) && drillLines(s.keys).length ? s : null;
  if (s?.kind === 'endgame') return ENDGAMES.some((e) => e.id === s.id) ? s : null;
  return null;
}

export function Train({ session, flavor, onSession, onExit }: { session: TrainSession; flavor: EngineFlavor; onSession: (s: TrainSession) => void; onExit: () => void }) {
  if (session.kind === 'puzzles') return <Puzzles theme={session.theme} onExit={onExit} />;
  if (session.kind === 'drill') return <Drill lines={drillLines(session.keys)} onExit={onExit} />;
  return <EndgamePractice key={session.id} endgame={ENDGAMES.find((e) => e.id === session.id)!} flavor={flavor} onNext={(id) => onSession({ kind: 'endgame', id })} onExit={onExit} />;
}
