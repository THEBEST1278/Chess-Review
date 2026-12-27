import { Chess } from 'chess.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { isPromotion, legalDests, replay } from '../lib/explore';
import { gameFingerprint, parseGame } from '../lib/pgn';
import { agreedDraw, appendUserMove, buildFriendPgn, describeFriendResult, detectResult, resignation, type PlayResult } from '../lib/play';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { Board } from './Board';
import { openBoardSettings } from './BoardSettings';
import { MoveList } from './MoveList';
import { pliesOf } from './Play';
import type { GameSource } from './Review';
import { isTyping } from './theme';

/** A two-player game on one device, saved in localStorage after every move. */
export interface FriendGame {
  white: string;
  black: string;
  /** Turn the board to face whoever is to move. */
  autoFlip: boolean;
  moves: string[];
  /** Set when the players ended the game themselves. */
  ended: { by: 'draw' } | { by: 'resign'; color: Color } | null;
  startedAt: number;
}

const FRIEND_GAME_KEY = 'friendGame';
const START = new Chess().fen();
/** Long enough to see the move land before the board turns around. */
const FLIP_DELAY_MS = 450;

export const saveFriendGame = (g: FriendGame) => save(FRIEND_GAME_KEY, g);

function resultOf(chess: Chess, ended: FriendGame['ended']): PlayResult | null {
  if (ended) return ended.by === 'draw' ? agreedDraw() : resignation(ended.color);
  return detectResult(chess);
}

/** The saved two-player game, if it is still in progress (and not corrupt). */
export function unfinishedFriendGame(): FriendGame | null {
  const g = load<FriendGame | null>(FRIEND_GAME_KEY, null);
  try {
    if (!g || g.ended || typeof g.white !== 'string' || typeof g.black !== 'string' || !Array.isArray(g.moves) || !g.moves.length) return null;
    return detectResult(replay(START, g.moves)) ? null : g;
  } catch {
    return null;
  }
}

interface Props {
  initial: FriendGame;
  onReview: (source: GameSource) => void;
  onNewGame: () => void;
}

export function Friend({ initial, onReview, onNewGame }: Props) {
  const [moves, setMoves] = useState(initial.moves);
  const [ended, setEnded] = useState(initial.ended);
  const [autoFlip, setAutoFlip] = useState(initial.autoFlip);
  const [confirm, setConfirm] = useState<'draw' | 'resign' | null>(null);
  const names = { w: initial.white, b: initial.black };

  const chess = useMemo(() => replay(START, moves), [moves]);
  const plies = useMemo(() => pliesOf(chess), [chess]);
  const fen = chess.fen();
  const turn = chess.turn();
  const toMove = turn === 'w' ? 'white' : 'black';
  const result = resultOf(chess, ended);
  const last = plies[plies.length - 1];
  const [orientation, setOrientation] = useState<'white' | 'black'>(initial.autoFlip ? toMove : 'white');
  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));

  useEffect(() => {
    saveFriendGame({ ...initial, moves, ended, autoFlip });
  }, [moves, ended, autoFlip]);

  useEffect(() => {
    if (!autoFlip || result) return;
    const timer = setTimeout(() => setOrientation(toMove), FLIP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [moves, autoFlip]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === 'f' || e.key === 'F') flip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const review = () => {
    const pgn = buildFriendPgn({ moves, names, result, date: new Date(initial.startedAt) });
    const date = new Date(initial.startedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    onReview({ id: gameFingerprint(parseGame(pgn)), pgn, white: { name: names.w }, black: { name: names.b }, subtitle: `In person · ${date}` });
  };

  const bar = (c: Color) => (
    <div class={`play-player friend-player ${!result && turn === c ? 'to-move' : ''}`}>
      <span class={`you-avatar piece-dot-${c}`} aria-hidden="true" />
      <div class="player-id">
        <span class="player-name">{names[c]}</span>
        <span class="player-rating">{c === 'w' ? 'White' : 'Black'}</span>
      </div>
      {!result && turn === c && <span class="turn-chip">Your turn</span>}
    </div>
  );
  const bottom: Color = orientation === 'white' ? 'w' : 'b';

  return (
    <div class="play">
      <section class="board-col">
        {bar(bottom === 'w' ? 'b' : 'w')}
        <div class="board-row">
          <Board
            fen={fen}
            orientation={orientation}
            lastMove={last ? [last.from, last.to] : undefined}
            arrows={[]}
            inCheck={!!last && /[+#]$/.test(last.san)}
            plyKey={moves.length}
            movable={{
              color: result ? undefined : toMove,
              dests: result ? new Map() : legalDests(fen),
              isPromotion: (from, to) => isPromotion(fen, from, to),
              onMove: (uci) => {
                if (ended) return;
                setConfirm(null);
                setMoves((m) => appendUserMove(m, uci, turn));
              },
            }}
          />
        </div>
        {bar(bottom)}
      </section>

      <section class="side">
        <div class={`card play-status ${result ? (result.winner ? 'outcome-win' : 'outcome-draw') : ''}`} aria-live="polite">
          {result ? (
            <>
              <span class="play-result">{result.winner ? `${names[result.winner]} won!` : 'Draw'}</span>
              <span class="muted">
                {describeFriendResult(result, names)} · {result.result.replace('1/2-1/2', '½–½')}
              </span>
              <div class="play-actions">
                {moves.length > 0 && (
                  <button class="btn btn-primary" onClick={review}>
                    Review this game
                  </button>
                )}
                <button class="btn" onClick={onNewGame}>
                  New game
                </button>
              </div>
            </>
          ) : (
            <>
              <span class="play-result">{names[turn]} to move</span>
              <span class="muted">{chess.inCheck() ? 'Check!' : 'Pass the device after each move.'}</span>
            </>
          )}
        </div>

        <div class="card moves-card">
          <MoveList plies={plies} moves={[]} current={plies.length} onSelect={() => undefined} badges={false} />
          {!plies.length && <p class="muted play-empty">{names.w} moves first.</p>}
        </div>

        <label class="switch friend-flip">
          <input type="checkbox" checked={autoFlip} onChange={(e) => setAutoFlip((e.target as HTMLInputElement).checked)} />
          <span class="switch-track" aria-hidden="true" />
          Turn the board after each move
        </label>

        <div class="play-buttons">
          <button class="btn" onClick={() => setMoves(moves.slice(0, -1))} disabled={!moves.length || !!ended} title="Undo the last move">
            Take back
          </button>
          {!result && (
            <>
              <button
                class={`btn ${confirm === 'draw' ? 'btn-danger' : ''}`}
                disabled={!moves.length}
                onClick={() => (confirm === 'draw' ? setEnded({ by: 'draw' }) : setConfirm('draw'))}
              >
                {confirm === 'draw' ? 'Both agree?' : 'Draw'}
              </button>
              <button
                class={`btn ${confirm === 'resign' ? 'btn-danger' : ''}`}
                disabled={!moves.length}
                title={`${names[turn]} resigns`}
                onClick={() => (confirm === 'resign' ? setEnded({ by: 'resign', color: turn }) : setConfirm('resign'))}
              >
                {confirm === 'resign' ? 'Confirm resign' : 'Resign'}
              </button>
            </>
          )}
          <button class="btn" onClick={flip} title="Flip board (F)">
            Flip
          </button>
          <button class="btn" onClick={openBoardSettings}>
            Board
          </button>
          {!result && (
            <button class="btn btn-ghost" onClick={onNewGame}>
              New game
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
