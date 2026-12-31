import { useEffect, useRef, useState } from 'preact/hooks';
import { PUZZLE_THEMES } from '../../config/puzzles';
import { isPromotion, legalDests, replay } from '../../lib/explore';
import { judge, loadPuzzles, pickPuzzle, record, solverOf, type Puzzle } from '../../lib/puzzles';
import { save } from '../../lib/storage';
import { Board } from '../Board';
import { MoveList } from '../MoveList';
import { PIECE_NAMES, pliesOf, ReplayControls, useReplay } from '../variantView';
import { BoardButtons, NextButton, TrainBar, useOrientation } from './parts';
import { countPuzzle } from '../daily';
import { loadProgress, PROGRESS_KEY } from './progress';

const SETUP_MS = 700;
const REPLY_MS = 450;
const WRONG_MS = 800;

interface Props {
  /** A theme id, 'mixed', or 'missed' for the ones to try again. */
  theme: string;
  onExit: () => void;
}

export function Puzzles({ theme, onExit }: Props) {
  const [all, setAll] = useState<Puzzle[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [round, setRound] = useState<{ n: number; puzzle: Puzzle } | null>(null);
  const [empty, setEmpty] = useState(false);
  // Skipped over within this session when retrying, so one hard puzzle doesn't keep coming up.
  const tried = useRef<string[]>([]);

  const next = (list: Puzzle[]) => {
    const progress = loadProgress();
    let puzzle: Puzzle | null;
    if (theme === 'missed') {
      const left = progress.missed.filter((id) => !tried.current.includes(id));
      puzzle = list.find((p) => p.id === left[0]) ?? null;
    } else puzzle = pickPuzzle(list, theme === 'mixed' ? null : theme, progress, Math.random);
    if (!puzzle) return setEmpty(true);
    tried.current.push(puzzle.id);
    setRound((r) => ({ n: (r?.n ?? 0) + 1, puzzle }));
  };
  const start = () => {
    setError(null);
    loadPuzzles().then(
      (list) => {
        setAll(list);
        next(list);
      },
      () => setError('The puzzles could not be loaded. Are you offline?'),
    );
  };
  useEffect(start, []);

  if (empty || !round || !all) {
    return (
      <div class="card play-status train-note">
        <span class="play-result">{empty ? 'All done!' : error ? 'No puzzles' : 'Loading puzzles…'}</span>
        {empty && <span class="muted">That was the last puzzle to retry.</span>}
        {error && <span class="error">{error}</span>}
        <div class="play-actions">
          {error && (
            <button class="btn btn-primary" onClick={start}>
              Try again
            </button>
          )}
          <button class="btn" onClick={onExit}>
            Back
          </button>
        </div>
      </div>
    );
  }
  return <OnePuzzle key={round.n} puzzle={round.puzzle} theme={theme} onNext={() => next(all)} onExit={onExit} />;
}

function OnePuzzle({ puzzle, theme, onNext, onExit }: { puzzle: Puzzle; theme: string; onNext: () => void; onExit: () => void }) {
  const you = solverOf(puzzle);
  const { orientation, flip } = useOrientation(you);
  const [line, setLine] = useState<string[]>([]);
  const [phase, setPhase] = useState<'solving' | 'showing' | 'done'>('solving');
  const [failed, setFailed] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const [hint, setHint] = useState(false);
  const [progress, setProgress] = useState(loadProgress);
  const before = useRef(progress.rating);
  const recorded = useRef(false);

  const chess = replay(puzzle.fen, line);
  const plies = pliesOf(chess);
  const fen = chess.fen();
  const yours = chess.turn() === you;
  const done = phase === 'done';
  const { at, goTo } = useReplay(done, plies.length);

  /** The first result counts; for the rating too, unless this is a retry. */
  const settle = (won: boolean) => {
    if (recorded.current) return;
    recorded.current = true;
    const old = loadProgress();
    const now = record(old, puzzle, won);
    const kept = theme === 'missed' ? { ...old, missed: now.missed } : now;
    save(PROGRESS_KEY, kept);
    if (won) countPuzzle();
    setProgress(kept);
  };
  const fail = () => {
    setFailed(true);
    settle(false);
  };

  // The other side's moves, and all of them when showing the answer.
  useEffect(() => {
    if (done || wrong || (phase === 'solving' && yours)) return;
    const timer = setTimeout(() => {
      const more = [...line, puzzle.moves[line.length]];
      setLine(more);
      if (more.length === puzzle.moves.length) setPhase('done');
    }, line.length ? (phase === 'showing' ? SETUP_MS : REPLY_MS) : SETUP_MS);
    return () => clearTimeout(timer);
  }, [line, phase, wrong]);

  useEffect(() => {
    if (!wrong) return;
    const timer = setTimeout(() => setWrong(null), WRONG_MS);
    return () => clearTimeout(timer);
  }, [wrong]);

  const onMove = (uci: string) => {
    if (phase !== 'solving' || !yours || wrong) return;
    setHint(false);
    const verdict = judge(puzzle, line.length, fen, uci);
    if (verdict === 'wrong') {
      setWrong(uci);
      return fail();
    }
    setLine([...line, uci]);
    if (verdict === 'solved') {
      setPhase('done');
      settle(true);
    }
  };

  const attempt = wrong ? pliesOf(replay(fen, [wrong]))[0] : undefined;
  const shown = attempt ?? (done ? plies[at - 1] : plies[plies.length - 1]);
  const moving = yours && !done && !wrong && phase === 'solving';
  const change = progress.rating - before.current;
  const side = you === 'w' ? 'White' : 'Black';
  const answer = puzzle.moves[line.length];
  const hinted = hint && moving ? chess.get(answer.slice(0, 2) as Parameters<typeof chess.get>[0]) : undefined;
  const themes = puzzle.themes.flatMap((t) => PUZZLE_THEMES.find(([id]) => id === t)?.[1] ?? []);
  const themeName = PUZZLE_THEMES.find(([id]) => id === theme)?.[1];

  const [title, note, tone] = done
    ? failed
      ? (['Here’s the answer', 'You’ll find it under Retry missed', 'bad'] as const)
      : (['Solved!', theme === 'missed' ? 'Off your list' : `Rating ${progress.rating} (+${change})`, 'good'] as const)
    : wrong
      ? (['Not that one', 'Have another look', 'bad'] as const)
      : phase === 'showing'
        ? (['Watch the answer', '', undefined] as const)
        : ([`Find the best move for ${side}`, line.length > 1 ? 'Yes! Keep going' : (themeName ?? 'Your turn'), line.length > 1 ? 'good' : undefined] as const);

  return (
    <div class="play">
      <section class="board-col">
        <TrainBar color={you} title={title} note={note} tone={tone} />
        <div class="board-row">
          <Board
            fen={shown?.fenAfter ?? puzzle.fen}
            orientation={orientation}
            lastMove={shown && [shown.from, shown.to]}
            classification={attempt ? 'mistake' : shown && shown.color === you && phase !== 'showing' && !(done && failed) ? 'best' : undefined}
            arrows={[]}
            inCheck={!!shown && /[+#]$/.test(shown.san)}
            mate={!!shown && shown.san.endsWith('#')}
            plyKey={attempt ? `x${wrong}` : done ? at : line.length}
            movable={{ color: moving ? (you === 'w' ? 'white' : 'black') : undefined, dests: moving ? legalDests(fen) : new Map(), isPromotion: (a, b) => isPromotion(fen, a, b), onMove }}
          />
        </div>
        {done && <ReplayControls at={at} length={plies.length} goTo={goTo} />}
      </section>

      <section class="side">
        <div class={`card play-status ${done ? (failed ? 'outcome-loss' : 'outcome-win') : ''}`}>
          {done ? (
            <>
              <div class="play-actions">
                <NextButton onClick={onNext}>Next puzzle</NextButton>
                <a class="btn btn-ghost" href={`https://lichess.org/training/${puzzle.id}`} target="_blank" rel="noreferrer">
                  Lichess ↗
                </a>
              </div>
              <span class="muted">
                Puzzle rating {puzzle.rating}
                {themes.length > 0 && ` · ${themes.join(', ')}`}
              </span>
            </>
          ) : (
            <>
              {hinted && (
                <strong role="status">
                  Look at your {PIECE_NAMES[hinted.type]} on {answer.slice(0, 2)}.
                </strong>
              )}
              {!hinted && <span class="muted">{failed ? 'Keep trying, or see the answer.' : 'Take your time. Your first try counts.'}</span>}
              <div class="play-actions">
                <button class="btn" disabled={!moving || hint} onClick={() => setHint(true)}>
                  Hint
                </button>
                <button
                  class="btn"
                  disabled={!moving}
                  onClick={() => {
                    fail();
                    setPhase('showing');
                  }}
                >
                  Show answer
                </button>
              </div>
            </>
          )}
        </div>
        <div class="card train-stats">
          <span>
            <strong>{progress.rating}</strong> rating
          </span>
          <span>
            <strong>{progress.streak}</strong> in a row
          </span>
          <span>
            <strong>{progress.solved}</strong> solved
          </span>
        </div>
        {plies.length > 1 && (
          <div class="card moves-card">
            <MoveList plies={plies} moves={[]} current={done ? at : plies.length} onSelect={(n) => done && goTo(n)} badges={false} />
          </div>
        )}
        <BoardButtons flip={flip} onExit={onExit} />
      </section>
    </div>
  );
}
