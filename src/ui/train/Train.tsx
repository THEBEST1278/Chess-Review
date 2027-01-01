import { useState } from 'preact/hooks';
import { ENDGAMES } from '../../config/endgames';
import { PUZZLE_THEMES } from '../../config/puzzles';
import type { EngineFlavor } from '../../engine/pool';
import { allLines, type DrillLine } from '../../lib/drill';
import { load, save } from '../../lib/storage';
import { Drill } from './Drill';
import { EndgamePractice } from './EndgamePractice';
import { famousById } from '../../lib/guess';
import type { GameSource } from '../Review';
import { GuessGame } from './GuessGame';
import { toPractice, type Mistake } from '../../lib/mistakes';
import { Mistakes } from './Mistakes';
import { loadMistakes, loadOwnLines } from './progress';
import { Rush } from './Rush';
import { Puzzles } from './Puzzles';

/** What is being practiced. Saved, so a refresh carries on with it. */
export type TrainSession = { kind: 'puzzles'; theme: string } | { kind: 'rush' } | { kind: 'drill'; keys: string[] } | { kind: 'endgame'; id: string }
  /** Guessing the moves of a famous game. */
  | { kind: 'guess'; id: string }
  /** One game's mistakes, or those of one player (or everyone) that are due. */
  | { kind: 'mistakes'; game: string }
  | { kind: 'mistakes'; player: string | null };

const SESSION_KEY = 'trainSession';
export const saveSession = (s: TrainSession) => save(SESSION_KEY, s);

const drillLines = (keys: string[]): DrillLine[] => {
  const all = allLines(loadOwnLines());
  return keys.flatMap((k) => all.find((l) => l.key === k) ?? []);
};

type MistakeSession = Extract<TrainSession, { kind: 'mistakes' }>;
const mistakesFor = (s: MistakeSession): Mistake[] => ('game' in s ? loadMistakes().filter((m) => m.game === s.game && !m.gone) : toPractice(loadMistakes(), s.player, Date.now()));

export function savedSession(): TrainSession | null {
  const s = load<TrainSession | null>(SESSION_KEY, null);
  if (s?.kind === 'puzzles') return s.theme === 'mixed' || s.theme === 'missed' || PUZZLE_THEMES.some(([id]) => id === s.theme) ? s : null;
  if (s?.kind === 'rush') return s;
  if (s?.kind === 'drill') return Array.isArray(s.keys) && drillLines(s.keys).length ? s : null;
  if (s?.kind === 'endgame') return ENDGAMES.some((e) => e.id === s.id) ? s : null;
  if (s?.kind === 'guess') return famousById(s.id) ? s : null;
  if (s?.kind === 'mistakes') return mistakesFor(s).length ? s : null;
  return null;
}

function MistakeRound({ session, ...props }: { session: MistakeSession; flavor: EngineFlavor; onExit: () => void }) {
  // Fixed at the start: solving one changes what is due.
  const [list] = useState(() => mistakesFor(session));
  return <Mistakes list={list} {...props} />;
}

export function Train({ session, flavor, onSession, onReview, onExit }: { session: TrainSession; flavor: EngineFlavor; onSession: (s: TrainSession) => void; onReview: (s: GameSource) => void; onExit: () => void }) {
  if (session.kind === 'puzzles') return <Puzzles theme={session.theme} onExit={onExit} />;
  if (session.kind === 'rush') return <Rush onRetry={() => onSession({ kind: 'puzzles', theme: 'missed' })} onExit={onExit} />;
  if (session.kind === 'drill') return <Drill lines={drillLines(session.keys)} onExit={onExit} />;
  if (session.kind === 'guess') return <GuessGame key={session.id} game={famousById(session.id)!} onReview={onReview} onExit={onExit} />;
  if (session.kind === 'mistakes') return <MistakeRound session={session} flavor={flavor} onExit={onExit} />;
  return <EndgamePractice key={session.id} endgame={ENDGAMES.find((e) => e.id === session.id)!} flavor={flavor} onNext={(id) => onSession({ kind: 'endgame', id })} onExit={onExit} />;
}
