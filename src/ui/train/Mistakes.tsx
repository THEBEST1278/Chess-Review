import { useEffect, useState } from 'preact/hooks';
import { getInteractiveEngine } from '../../engine/interactive';
import type { EngineFlavor } from '../../engine/pool';
import { grade, whenDue } from '../../lib/drill';
import { isPromotion, legalDests, replay, terminalState } from '../../lib/explore';
import { GOOD_ENOUGH, type Mistake } from '../../lib/mistakes';
import { sideToMove, uciToSan } from '../../lib/pgn';
import { winPercent } from '../../lib/winprob';
import { Board } from '../Board';
import { MoveList } from '../MoveList';
import { PIECE_NAMES, pliesOf, ReplayControls, useReplay } from '../variantView';
import { BoardButtons, NextButton, TrainBar, useOrientation } from './parts';
import { countPuzzle } from '../daily';
import { updateMistake } from './progress';

const SETUP_MS = 700;
const WRONG_MS = 900;
const DEPTH = 14;

/** Does a move that isn't on the list hold up as well? */
async function holdsUp(m: Mistake, uci: string, flavor: EngineFlavor): Promise<boolean> {
  const end = terminalState(replay(m.fen, [uci]));
  if (end) return end === 'checkmate' || m.ep - 0.5 < GOOD_ENOUGH;
  const res = await getInteractiveEngine(flavor).search({ startFen: m.fen, moves: [uci], depth: DEPTH, multiPv: 1, maxMs: 2500 });
  const reply = res?.lines[0];
  return !!reply && m.ep - (1 - winPercent(reply.score) / 100) < GOOD_ENOUGH;
}

export function Mistakes({ list, flavor, onExit }: { list: Mistake[]; flavor: EngineFlavor; onExit: () => void }) {
  const [n, setN] = useState(0);
  const [clean, setClean] = useState(0);
  if (n === list.length) {
    return (
      <div class="card play-status train-note">
        <span class="play-result">All done!</span>
        <span class="muted">
          {clean} of {list.length} right on the first try. The others come back next time.
        </span>
        <div class="play-actions">
          <NextButton onClick={onExit}>Done</NextButton>
        </div>
      </div>
    );
  }
  return <OneMistake key={list[n].id} mistake={list[n]} count={`${n + 1} of ${list.length}`} flavor={flavor} onClean={() => setClean((c) => c + 1)} onNext={() => setN(n + 1)} onExit={onExit} />;
}

interface OneProps {
  mistake: Mistake;
  count: string;
  flavor: EngineFlavor;
  onClean: () => void;
  onNext: () => void;
  onExit: () => void;
}

function OneMistake({ mistake: m, count, flavor, onClean, onNext, onExit }: OneProps) {
  const you = sideToMove(m.fen);
  const { orientation, flip } = useOrientation(you);
  const [set, setSet] = useState(!m.setup);
  const [checking, setChecking] = useState<string | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [hint, setHint] = useState(false);
  /** The line shown at the end: your move, or the best one and what follows. */
  const [answer, setAnswer] = useState<string[] | null>(null);
  const [due, setDue] = useState(0);

  useEffect(() => {
    if (set) return;
    const timer = setTimeout(() => setSet(true), SETUP_MS);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => {
    if (!wrong) return;
    const timer = setTimeout(() => setWrong(null), WRONG_MS);
    return () => clearTimeout(timer);
  }, [wrong]);

  const settle = (won: boolean) => {
    if (failed) return;
    const card = grade(m.card, won, Date.now());
    updateMistake(m.id, { card });
    setDue(card.due);
    if (won) {
      onClean();
      countPuzzle();
    } else setFailed(true);
  };
  const right = (uci: string) => {
    settle(true);
    setAnswer(uci === m.line[0] ? m.line : [uci]);
  };

  // Moves the review didn't look at are checked by Stockfish.
  useEffect(() => {
    if (!checking) return;
    let live = true;
    holdsUp(m, checking, flavor)
      .catch(() => false)
      .then((ok) => {
        if (!live) return;
        setChecking(null);
        if (ok) return right(checking);
        setWrong(checking);
        settle(false);
      });
    return () => {
      live = false;
      getInteractiveEngine(flavor).cancel();
    };
  }, [checking]);

  const moving = set && !answer && !checking && !wrong;
  const onMove = (uci: string) => {
    if (!moving) return;
    setHint(false);
    if (m.good.includes(uci)) return right(uci);
    if (uci !== m.played) return setChecking(uci);
    setWrong(uci);
    settle(false);
  };

  const lineEnd = replay(m.fen, answer ?? []);
  const plies = pliesOf(lineEnd);
  // Open on the move itself; the rest is there to step through.
  const { at, goTo } = useReplay(!!answer, plies.length);
  useEffect(() => {
    if (answer) goTo(1);
  }, [answer]);
  const setup = m.setup && pliesOf(replay(m.setup.fen, [m.setup.uci]))[0];
  const tried = wrong ?? checking;
  const attempt = tried ? pliesOf(replay(m.fen, [tried]))[0] : undefined;
  const shown = attempt ?? (answer && at > 0 ? plies[at - 1] : set ? setup : undefined);
  const best = m.good[0];
  const piece = replay(m.fen, []).get(best.slice(0, 2) as Parameters<ReturnType<typeof replay>['get']>[0]);

  const [title, note, tone] = answer
    ? failed
      ? ([`The move was ${uciToSan(m.fen, best)}`, 'It will come back', 'bad'] as const)
      : ([answer[0] === best ? 'Yes, that’s it!' : 'That works too!', `Again ${whenDue(due, Date.now())}`, 'good'] as const)
    : checking
      ? (['Checking your move…', 'Stockfish is having a look', undefined] as const)
      : wrong
        ? ([wrong === m.played ? 'That’s what you played' : 'Not that one', 'Have another look', 'bad'] as const)
        : ([`Better than ${m.playedSan}?`, count, undefined] as const);

  return (
    <div class="play">
      <section class="board-col">
        <TrainBar color={you} title={title} note={note} tone={tone} />
        <div class="board-row">
          <Board
            fen={shown?.fenAfter ?? (set ? m.fen : m.setup!.fen)}
            orientation={orientation}
            lastMove={shown && [shown.from, shown.to]}
            classification={wrong ? 'mistake' : answer && at === 1 ? 'best' : undefined}
            arrows={[]}
            inCheck={!!shown && /[+#]$/.test(shown.san)}
            mate={!!shown && shown.san.endsWith('#')}
            plyKey={wrong ? `x${wrong}` : answer ? `a${at}` : String(set) + checking}
            movable={{ color: moving ? (you === 'w' ? 'white' : 'black') : undefined, dests: moving ? legalDests(m.fen) : new Map(), isPromotion: (a, b) => isPromotion(m.fen, a, b), onMove }}
          />
        </div>
        {answer && plies.length > 1 && <ReplayControls at={at} length={plies.length} goTo={goTo} />}
      </section>

      <section class="side">
        <div class={`card play-status ${answer ? (failed ? 'outcome-loss' : 'outcome-win') : ''}`}>
          <span class="play-result">Against {m.rival}</span>
          {answer ? (
            <>
              <span class="muted">
                {m.playedSan} was a {m.kind === 'miss' ? 'missed chance' : m.kind}.{plies.length > 1 && ' Step on to see how it goes from here.'}
              </span>
              <div class="play-actions">
                <NextButton onClick={onNext}>Next</NextButton>
                <button
                  class="btn"
                  onClick={() => {
                    updateMistake(m.id, { gone: true });
                    onNext();
                  }}
                >
                  Don’t show again
                </button>
              </div>
            </>
          ) : (
            <>
              <span class="muted">
                {hint && piece ? `Look at your ${PIECE_NAMES[piece.type]} on ${best.slice(0, 2)}.` : `You played ${m.playedSan} here, ${m.kind === 'miss' ? 'and missed a chance' : `a ${m.kind}`}. Find something better.`}
              </span>
              <div class="play-actions">
                <button class="btn" disabled={!moving || hint} onClick={() => setHint(true)}>
                  Hint
                </button>
                <button
                  class="btn"
                  disabled={!moving}
                  onClick={() => {
                    settle(false);
                    setAnswer(m.line);
                  }}
                >
                  Show answer
                </button>
              </div>
            </>
          )}
        </div>
        {answer && (
          <div class="card moves-card">
            <MoveList plies={plies} moves={[]} current={at} onSelect={goTo} badges={false} />
          </div>
        )}
        <BoardButtons flip={flip} onExit={onExit} />
      </section>
    </div>
  );
}
