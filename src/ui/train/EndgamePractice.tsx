import { useEffect, useMemo, useState } from 'preact/hooks';
import { ENDGAMES, HOLD_MOVES, type Endgame } from '../../config/endgames';
import { BOT_MIN_THINK_MS } from '../../config/play';
import { getInteractiveEngine } from '../../engine/interactive';
import type { EngineFlavor } from '../../engine/pool';
import { endgameOutcome, hasSlipped } from '../../lib/endgame';
import { isPromotion, legalDests, replay } from '../../lib/explore';
import { appendUserMove, describeResult, detectResult } from '../../lib/play';
import { save } from '../../lib/storage';
import { Board } from '../Board';
import { MoveList } from '../MoveList';
import { pliesOf } from '../variantView';
import { BoardButtons, TrainBar, useOrientation } from './parts';
import { ENDGAMES_KEY, loadEndgames } from './progress';

const DEPTH = 14;

interface Props {
  endgame: Endgame;
  flavor: EngineFlavor;
  onNext: (id: string) => void;
  onExit: () => void;
}

export function EndgamePractice({ endgame, flavor, onNext, onExit }: Props) {
  const you = endgame.color;
  const { orientation, flip } = useOrientation(you);
  const [moves, setMoves] = useState<string[]>([]);
  /** The move that gave the goal away, as the number of moves played by then. */
  const [slip, setSlip] = useState<number | null>(null);
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const game = useMemo(() => {
    const chess = replay(endgame.fen, moves);
    return { fen: chess.fen(), turn: chess.turn(), plies: pliesOf(chess), result: detectResult(chess) };
  }, [moves]);
  const { fen, turn, plies, result } = game;
  const yourMoves = plies.filter((p) => p.color === you).length;
  const slipped = slip !== null && moves.length >= slip;
  // (Only once Stockfish has answered, so a slip on the last move is noticed.)
  const outcome = endgameOutcome(endgame, result, turn === you ? yourMoves : 0, slipped);
  const last = plies[plies.length - 1];

  useEffect(() => {
    if (outcome || turn === you) return setThinking(false);
    let live = true;
    const engine = getInteractiveEngine(flavor);
    const started = performance.now();
    setThinking(true);
    setError(null);
    engine
      .search({ startFen: endgame.fen, moves, depth: DEPTH, multiPv: 1, maxMs: 3000 })
      .then(async (res) => {
        const best = res?.lines[0];
        if (!live || !best) return;
        const wait = BOT_MIN_THINK_MS - (performance.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        if (!live) return;
        if (!slipped && hasSlipped(endgame, best.score)) setSlip(moves.length);
        setMoves([...moves, best.move]);
      })
      .catch((e: Error) => live && setError(`Stockfish stopped: ${e.message}`))
      .finally(() => live && setThinking(false));
    return () => {
      live = false;
      engine.cancel();
    };
  }, [moves]);

  useEffect(() => {
    if (outcome === 'done') save(ENDGAMES_KEY, [...new Set([...loadEndgames(), endgame.id])]);
  }, [outcome]);

  const rewind = (to: number) => {
    if (slip !== null && to < slip) setSlip(null);
    setMoves(moves.slice(0, to));
  };
  const lastYours = plies.reduce((n, p, i) => (p.color === you ? i : n), -1);
  const next = ENDGAMES[ENDGAMES.indexOf(endgame) + 1];
  const side = you === 'w' ? 'White' : 'Black';
  const goal = endgame.goal === 'win' ? 'win' : 'hold the draw';
  const moving = !outcome && turn === you;

  return (
    <div class="play">
      <section class="board-col">
        <TrainBar
          color={you}
          title={outcome === 'done' ? (endgame.goal === 'win' ? 'You won it!' : 'You held it!') : outcome ? 'Not this time' : `${side} to ${goal}`}
          note={outcome ? (result ? describeResult(result, you) : `${HOLD_MOVES} moves without slipping`) : slipped ? 'It has slipped away' : thinking ? 'Stockfish is thinking…' : endgame.name}
          tone={outcome === 'done' ? 'good' : outcome || slipped ? 'bad' : undefined}
        />
        <div class="board-row">
          <Board
            fen={fen}
            orientation={orientation}
            lastMove={last && [last.from, last.to]}
            arrows={[]}
            inCheck={!!last && /[+#]$/.test(last.san)}
            mate={!!last && last.san.endsWith('#')}
            plyKey={moves.length}
            movable={{
              color: moving ? (you === 'w' ? 'white' : 'black') : undefined,
              dests: moving ? legalDests(fen) : new Map(),
              isPromotion: (a, b) => isPromotion(fen, a, b),
              onMove: (uci) => setMoves((m) => appendUserMove(m, uci, you, endgame.fen)),
            }}
          />
        </div>
      </section>

      <section class="side">
        <div class={`card play-status ${outcome ? (outcome === 'done' ? 'outcome-win' : 'outcome-loss') : ''}`} aria-live="polite">
          <span class="play-result">{endgame.name}</span>
          {!outcome && slipped ? (
            <>
              <span class="muted">
                {plies[slip! - 1].san} {endgame.goal === 'win' ? 'lets the win go.' : 'gives White a winning position.'}
              </span>
              <div class="play-actions">
                <button class="btn btn-primary" onClick={() => rewind(slip! - 1)}>
                  Take it back
                </button>
              </div>
            </>
          ) : (
            <span class="muted">{endgame.tip}</span>
          )}
          {endgame.goal === 'draw' && !outcome && !slipped && (
            <span class="muted">
              Hold on for {HOLD_MOVES - yourMoves} more move{HOLD_MOVES - yourMoves === 1 ? '' : 's'}.
            </span>
          )}
          {error && <p class="error">{error}</p>}
          {outcome && (
            <div class="play-actions">
              {outcome === 'done' && next && (
                <button class="btn btn-primary" onClick={() => onNext(next.id)}>
                  Next: {next.name}
                </button>
              )}
              <button class={`btn ${outcome === 'done' && next ? '' : 'btn-primary'}`} onClick={() => rewind(0)}>
                Play it again
              </button>
            </div>
          )}
        </div>
        <div class="card moves-card">
          <MoveList plies={plies} moves={[]} current={plies.length} onSelect={() => undefined} badges={false} />
        </div>
        <BoardButtons flip={flip} onExit={onExit}>
          <button class="btn" disabled={lastYours < 0} onClick={() => rewind(lastYours)}>
            Take back
          </button>
          <button class="btn" disabled={!moves.length} onClick={() => rewind(0)}>
            Restart
          </button>
        </BoardButtons>
      </section>
    </div>
  );
}
