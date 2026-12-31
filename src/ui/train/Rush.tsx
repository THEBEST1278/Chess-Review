import { useEffect, useRef, useState } from 'preact/hooks';
import { isPromotion, legalDests, replay } from '../../lib/explore';
import { judge, loadPuzzles, solverOf, type Puzzle } from '../../lib/puzzles';
import { clockText, pickRush, RUSH_LIVES, RUSH_MS } from '../../lib/rush';
import { Board } from '../Board';
import { play } from '../sounds';
import { pliesOf } from '../variantView';
import { NextButton } from './parts';
import { countPuzzle } from '../daily';
import { loadRush, saveRush } from './progress';

const SETUP_MS = 350;
const REPLY_MS = 250;
const RIGHT_MS = 350;
const WRONG_MS = 750;
const HURRY_MS = 10_000;

interface Try {
  puzzle: Puzzle;
  won: boolean;
}

export function Rush({ onRetry, onExit }: { onRetry: () => void; onExit: () => void }) {
  const [all, setAll] = useState<Puzzle[] | null>(null);
  const [error, setError] = useState(false);
  const [run, setRun] = useState(0);
  const [result, setResult] = useState<{ tries: Try[]; record: boolean; reason: string } | null>(null);
  const fetchAll = () => {
    setError(false);
    loadPuzzles().then(setAll, () => setError(true));
  };
  useEffect(fetchAll, []);
  const { best } = loadRush();

  if (all && run && !result) {
    return (
      <RushRun
        key={run}
        all={all}
        best={best}
        onExit={onExit}
        onOver={(tries, reason) => {
          const score = tries.filter((t) => t.won).length;
          saveRush(score, tries.filter((t) => !t.won).map((t) => t.puzzle.id));
          setResult({ tries, reason, record: score > best });
          play('over');
        }}
      />
    );
  }
  const go = () => {
    setResult(null);
    setRun((n) => n + 1);
  };
  const score = result?.tries.filter((t) => t.won).length ?? 0;
  const missed = result ? result.tries.length - score : 0;
  return (
    <div class="card play-status train-note rush-card">
      <span class="play-result">{result ? result.reason : 'Puzzle rush'}</span>
      {result ? (
        <>
          <strong class="rush-score">{score}</strong>
          <span class={result.record ? 'rush-record' : 'muted'}>{result.record ? 'New best!' : `solved · your best is ${best}`}</span>
          <Marks tries={result.tries} />
        </>
      ) : (
        <span class="muted">
          Solve as many as you can in 3 minutes. They get harder as you go, and {RUSH_LIVES} misses end it.{best > 0 && ` Your best is ${best}.`}
        </span>
      )}
      {error && <span class="error">The puzzles could not be loaded. Are you offline?</span>}
      <div class="play-actions">
        {error ? (
          <button class="btn btn-primary" onClick={fetchAll}>
            Try again
          </button>
        ) : (
          all && (
            <NextButton key={run} onClick={go}>
              {result ? 'Play again' : 'Start the clock'}
            </NextButton>
          )
        )}
        {missed > 0 && (
          <button class="btn" onClick={onRetry}>
            Retry missed
          </button>
        )}
        <button class="btn btn-ghost" onClick={onExit}>
          {result ? 'Done' : 'Back'}
        </button>
      </div>
    </div>
  );
}

function Marks({ tries }: { tries: Try[] }) {
  return (
    <div class="rush-marks">
      {tries.map(({ puzzle, won }) => (
        <span key={puzzle.id} class={won ? 'rush-won' : 'rush-lost'} title={`${won ? 'Solved' : 'Missed'}, rated ${puzzle.rating}`}>
          {won ? '✓' : '✗'}
        </span>
      ))}
    </div>
  );
}

function RushRun({ all, best, onOver, onExit }: { all: Puzzle[]; best: number; onOver: (tries: Try[], reason: string) => void; onExit: () => void }) {
  const [tries, setTries] = useState<Try[]>([]);
  const [puzzle, setPuzzle] = useState(() => pickRush(all, 0, new Set(), Math.random));
  const [line, setLine] = useState<string[]>([]);
  /** How the puzzle on the board ended; a wrong move stays in view for a moment. */
  const [verdict, setVerdict] = useState<{ won: boolean; uci: string } | null>(null);
  const [deadline] = useState(() => Date.now() + RUSH_MS);
  const [left, setLeft] = useState(RUSH_MS);
  const over = useRef(false);

  const you = solverOf(puzzle);
  const chess = replay(puzzle.fen, line);
  const fen = chess.fen();
  const yours = chess.turn() === you;
  const solved = tries.filter((t) => t.won).length;
  const misses = tries.length - solved;

  const finish = (reason: string) => {
    if (over.current) return;
    over.current = true;
    onOver(tries, reason);
  };
  const latest = useRef(finish);
  latest.current = finish;

  useEffect(() => {
    let second = Infinity;
    const timer = setInterval(() => {
      const now = deadline - Date.now();
      setLeft(now);
      const s = Math.ceil(now / 1000);
      if (now <= HURRY_MS && now > 0 && s < second) play('tick');
      second = s;
      if (now <= 0) latest.current('Time’s up!');
    }, 100);
    return () => clearInterval(timer);
  }, []);

  // Their moves.
  useEffect(() => {
    if (verdict || yours) return;
    const timer = setTimeout(() => setLine([...line, puzzle.moves[line.length]]), line.length ? REPLY_MS : SETUP_MS);
    return () => clearTimeout(timer);
  }, [puzzle, line, verdict]);

  // On to the next one.
  useEffect(() => {
    if (!verdict) return;
    const timer = setTimeout(() => {
      if (misses >= RUSH_LIVES) return latest.current(`${RUSH_LIVES} misses!`);
      setPuzzle(pickRush(all, solved, new Set(tries.map((t) => t.puzzle.id)), Math.random));
      setLine([]);
      setVerdict(null);
    }, verdict.won ? RIGHT_MS : WRONG_MS);
    return () => clearTimeout(timer);
  }, [verdict]);

  const moving = yours && !verdict;
  const onMove = (uci: string) => {
    if (!moving) return;
    const ruling = judge(puzzle, line.length, fen, uci);
    if (ruling === 'right') return setLine([...line, uci]);
    const won = ruling === 'solved';
    play(won ? 'good' : 'bad', 60);
    if (won) countPuzzle();
    setTries([...tries, { puzzle, won }]);
    setVerdict({ won, uci });
  };

  const plies = pliesOf(verdict ? replay(fen, [verdict.uci]) : chess);
  const shown = plies[plies.length - 1];
  const hurry = left <= HURRY_MS;

  return (
    <div class="play">
      <section class="board-col">
        <div class={`play-player train-bar rush-bar ${verdict ? (verdict.won ? 'train-good' : 'train-bad') : ''}`}>
          <span class={`you-avatar piece-dot-${you}`} aria-hidden="true" />
          <div class="player-id">
            <span class="player-name">{you === 'w' ? 'White' : 'Black'} to move</span>
            <span class="player-rating" aria-label={`${misses} of ${RUSH_LIVES} misses`}>
              {Array.from({ length: RUSH_LIVES }, (_, i) => (
                <span key={i} class={`rush-life ${i < misses ? 'used' : ''}`} aria-hidden="true">
                  ✗
                </span>
              ))}
            </span>
          </div>
          <strong class="rush-solved" aria-label={`${solved} solved`}>
            {solved}
          </strong>
          <span class={`rush-clock ${hurry ? 'rush-hurry' : ''}`} role="timer">
            {clockText(left)}
          </span>
        </div>
        <div class="board-row">
          <Board
            fen={shown?.fenAfter ?? puzzle.fen}
            orientation={you === 'w' ? 'white' : 'black'}
            lastMove={shown && [shown.from, shown.to]}
            classification={verdict ? (verdict.won ? 'best' : 'mistake') : undefined}
            arrows={[]}
            inCheck={!!shown && /[+#]$/.test(shown.san)}
            mate={!!shown && shown.san.endsWith('#')}
            plyKey={`${puzzle.id}${line.length}${verdict ? 'v' : ''}`}
            movable={{ color: moving ? (you === 'w' ? 'white' : 'black') : undefined, dests: moving ? legalDests(fen) : new Map(), isPromotion: (a, b) => isPromotion(fen, a, b), onMove }}
          />
        </div>
      </section>
      <section class="side">
        <div class="card play-status">
          <span class="play-result">Puzzle rush</span>
          <span class="muted">{best ? (solved > best ? 'You’re past your best!' : `Your best is ${best}.`) : 'Set your first score.'}</span>
          {tries.length > 0 && <Marks tries={tries} />}
        </div>
        <div class="play-buttons">
          <button class="btn btn-ghost" onClick={onExit}>
            Give up
          </button>
        </div>
      </section>
    </div>
  );
}
