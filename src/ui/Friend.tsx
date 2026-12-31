import { useEffect, useMemo, useState } from 'preact/hooks';
import { timeoutResult, type GameClock } from '../lib/clock';
import { playableWithFriend } from '../config/variants';
import { isSetup, variantOf, type CustomSetup } from '../lib/custom';
import { agreedDraw, appendUserMove, describeFriendResult, resignation, type PlayResult } from '../lib/play';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { useAwake } from './awake';
import { Board } from './Board';
import { CopyGame } from './CopyGame';
import { friendSource } from './gameSource';
import { ClockFace, useGameClock } from './clock';
import { countGame } from './daily';
import { openBoardSettings } from './BoardSettings';
import { ShareGif } from './ShareGif';
import { MoveList } from './MoveList';
import type { GameSource } from './Review';
import { isTyping } from './theme';
import { Captured } from './Captured';
import { materialOf } from '../lib/captured';
import { toFen } from '../lib/variantRules';
import { START, BangNews, boardFen, booms, ReplayControls, revealed, RouletteCount, snailState, useLanding, useReplay, viewGame, withLuck } from './variantView';

/** A two-player game on one device, saved in localStorage after every move. */
export interface FriendGame {
  white: string;
  black: string;
  /** Turn the board to face whoever is to move. */
  autoFlip: boolean;
  moves: string[];
  /** Set when the players ended the game themselves. */
  ended: { by: 'draw' } | { by: 'resign' | 'time'; color: Color } | null;
  startedAt: number;
  clock?: GameClock;
  /** Variant id; normal chess when missing. */
  variant?: string;
  /** The playground: this game's own pieces and rules, instead of a variant from the list. */
  custom?: CustomSetup;
}

export const FRIEND_GAME_KEY = 'friendGame';
/** One slot for all variants, the playground included (which came first, hence the name). */
const VARIANT_FRIEND_GAME_KEY = 'customFriendGame';
/** Long enough to see the move land before the board turns around. */
const FLIP_DELAY_MS = 450;

/** (Playground games saved by older versions have no variant id.) */
export const isVariantGame = (g: FriendGame) => !!g.variant || !!g.custom;
export const saveFriendGame = (g: FriendGame) => save(isVariantGame(g) ? VARIANT_FRIEND_GAME_KEY : FRIEND_GAME_KEY, g);

export function friendResult(played: PlayResult | null, ended: FriendGame['ended'], fen: string): PlayResult | null {
  if (ended) return ended.by === 'draw' ? agreedDraw() : ended.by === 'time' ? timeoutResult(fen, ended.color) : resignation(ended.color);
  return played;
}

/** The saved two-player game, if it is still in progress (and not corrupt). */
export function unfinishedFriendGame(ofVariant = false): FriendGame | null {
  const g = load<FriendGame | null>(ofVariant ? VARIANT_FRIEND_GAME_KEY : FRIEND_GAME_KEY, null);
  try {
    if (!g || g.ended || typeof g.white !== 'string' || typeof g.black !== 'string' || !Array.isArray(g.moves) || !g.moves.length) return null;
    if (g.custom && !isSetup(g.custom)) return null;
    const variant = variantOf(g);
    if (ofVariant && !(variant && playableWithFriend(variant))) return null;
    return viewGame(g.moves, variant).result ? null : g;
  } catch {
    return null;
  }
}

interface Props {
  initial: FriendGame;
  onReview: (source: GameSource) => void;
  onNewGame: () => void;
  /** The same game again, from the start. */
  onRematch: () => void;
}

export function Friend({ initial, onReview, onNewGame, onRematch }: Props) {
  const [moves, setMoves] = useState(initial.moves);
  const [ended, setEnded] = useState(initial.ended);
  const [autoFlip, setAutoFlip] = useState(initial.autoFlip);
  const [confirm, setConfirm] = useState<'draw' | 'resign' | null>(null);
  const names = { w: initial.white, b: initial.black };

  const [variant] = useState(() => variantOf(initial));
  const view = useMemo(() => viewGame(moves, variant), [moves]);
  const { fen, plies, turn, variantGame } = view;
  const { landed, meteor, show } = useLanding(variantGame, moves);
  const toMove = turn === 'w' ? 'white' : 'black';
  const result = friendResult(view.result, ended, fen);
  useAwake(!result, moves.length);
  const last = plies[plies.length - 1];
  // A finished game with its own rules can't go to the review, so it is replayed here.
  const canReplay = !!variant && !!result && plies.length > 0;
  const { at, goTo, reset: resetReplay } = useReplay(canReplay, plies.length);
  const shown = canReplay ? plies[at - 1] : last;
  const snailInfo = snailState(variant, shown?.fenAfter ?? variant?.startFen ?? '', !!result);
  const owner = (c: Color) => ({ name: names[c], own: `${names[c]}’s` });
  const shownFen = landed ? boardFen(landed) : canReplay ? revealed(shown?.fenAfter ?? variant!.startFen) : fen;
  const startFen = variant?.startFen ?? START;
  const material = materialOf(startFen, landed ? toFen(landed) : (shown?.fenAfter ?? startFen));
  const [orientation, setOrientation] = useState<'white' | 'black'>(initial.autoFlip ? toMove : 'white');
  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));

  // The first move is free.
  const running = result || !moves.length ? null : turn;
  const keep = () => saveFriendGame({ ...initial, moves, ended, autoFlip, clock: clock.current });
  const clock = useGameClock(initial.clock, { running, audible: () => true, onFlag: (color) => setEnded({ by: 'time', color }), onSave: keep });
  useEffect(keep, [moves, ended, autoFlip]);
  useEffect(() => {
    if (result) countGame(`f${initial.startedAt}`, moves.length, !ended);
  }, [!!result]);

  useEffect(() => {
    if (!autoFlip || result) return;
    const timer = setTimeout(() => setOrientation(toMove), show + FLIP_DELAY_MS);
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

  const source = () => friendSource({ moves, names, result, startedAt: initial.startedAt });
  const review = () => onReview(source());

  const bar = (c: Color) => (
    <div class={`play-player friend-player ${!result && turn === c ? 'to-move' : ''}`}>
      <span class={`you-avatar piece-dot-${c}`} aria-hidden="true" />
      <div class="player-id">
        <span class="player-name">{names[c]}</span>
        <span class="player-rating">
          {c === 'w' ? 'White' : 'Black'}
          <Captured material={material} color={c} />
        </span>
      </div>
      {!result && turn === c && !clock.current && <span class="turn-chip">Your turn</span>}
      {variant?.roulette && <RouletteCount moves={moves.slice(0, canReplay ? at : undefined)} color={c} />}
      <ClockFace clock={clock.current} color={c} running={running} />
    </div>
  );
  const bottom: Color = orientation === 'white' ? 'w' : 'b';

  return (
    <div class="play">
      <section class="board-col">
        {bar(bottom === 'w' ? 'b' : 'w')}
        <div class="board-row">
          <Board
            fen={shownFen}
            orientation={orientation}
            lastMove={shown ? [shown.from, shown.to] : undefined}
            arrows={[]}
            inCheck={!landed && !!shown && /[+#]/.test(shown.san)}
            mate={!landed && !!shown && shown.san.endsWith('#')}
            plyKey={canReplay ? at : moves.length}
            promotions={variant && (variant.promotions ?? ['q', variant.knight, 'r', 'b'])}
            booms={landed ? undefined : booms(variantGame, shown, variant)}
            meteor={meteor}
            snails={snailInfo?.onBoard}
            movable={{
              color: result || landed ? undefined : toMove,
              dests: result || landed ? new Map() : view.dests,
              isPromotion: view.isPromotion,
              game: true,
              onMove: (uci) => {
                if (ended) return;
                setConfirm(null);
                const played = withLuck(uci, variant, variantGame);
                // A board that lags the game (after a take-back, say) is never trusted.
                if (variant) setMoves((m) => (m === moves && view.ucis.includes(uci) ? [...m, played] : m));
                else setMoves((m) => appendUserMove(m, uci, turn));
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
                {moves.length > 0 && !variant && (
                  <button class="btn btn-primary" onClick={review}>
                    Review this game
                  </button>
                )}
                {!variant && plies.length > 0 && <ShareGif orientation={orientation} game={{ startFen: START, plies, names, score: result.result.replace('1/2-1/2', '½–½').replace('-', '–') }} />}
                <button class="btn" onClick={onRematch}>
                  Rematch
                </button>
                <button class="btn" onClick={onNewGame}>
                  New game
                </button>
              </div>
            </>
          ) : (
            <>
              <span class="play-result">{names[turn]} to move</span>
              <span class="muted">
                {variant && `${variant.name} · `}
                {!landed && !!last && /[+#]/.test(last.san) ? 'Check!' : 'Pass the device after each move.'}
              </span>
            </>
          )}
          {!landed && <BangNews game={variantGame} ply={shown} owner={owner} bad={() => true} />}
          {!result && snailInfo?.hunted && <strong class="boom-text">🐌 {names[turn]}, move your king or the snail gets it!</strong>}
          {!result && snailInfo && <span class="muted">🐌 {snailInfo.clock}</span>}
        </div>

        {canReplay && <ReplayControls at={at} length={plies.length} goTo={goTo} />}
        <div class="card moves-card">
          <MoveList plies={plies} moves={[]} current={canReplay ? at : plies.length} onSelect={canReplay ? goTo : () => undefined} badges={false} />
          {!plies.length && <p class="muted play-empty">{names.w} moves first.</p>}
        </div>

        <label class="switch friend-flip">
          <input type="checkbox" checked={autoFlip} onChange={(e) => setAutoFlip((e.target as HTMLInputElement).checked)} />
          <span class="switch-track" aria-hidden="true" />
          Turn the board after each move
        </label>

        <div class="play-buttons">
          {!variant?.noTakeBack && (
            <button
              class="btn"
              onClick={() => {
                resetReplay();
                setMoves(moves.slice(0, -1));
              }}
              disabled={!moves.length || !!ended}
              title="Undo the last move"
            >
              Take back
            </button>
          )}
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
          {!variant && <CopyGame disabled={!moves.length} pgn={() => source().pgn} />}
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
