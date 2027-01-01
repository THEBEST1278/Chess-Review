import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { variantById } from '../config/variants';
import { ONLINE_WIN } from '../lib/badges';
import { materialOf } from '../lib/captured';
import type { SiteGame } from '../lib/games';
import { fetchLichessGame, fetchRatingChange, gameUrl, signed } from '../lib/lichess';
import { lichessUser } from '../lib/lichessAuth';
import { keepStream, post } from '../lib/lichessPlay';
import { chatLine, clockText, isLive, ONLINE_VARIANTS, onGameMessage, onlineResult, runningClock, timeLeft, type ChatLine, type GameState, type OnlineGame } from '../lib/online';
import type { Color } from '../lib/types';
import { toFen } from '../lib/variantRules';
import { useAwake } from './awake';
import { Board } from './Board';
import { countGame } from './daily';
import { addFeat } from './feats';
import { openBoardSettings } from './BoardSettings';
import { Captured } from './Captured';
import { clearLive, markLive } from './liveGame';
import { MoveList } from './MoveList';
import { OnlineChat } from './OnlineChat';
import { OnlineRematch } from './OnlineRematch';
import { isTyping } from './theme';
import { BangNews, boardFen, booms, ReplayControls, revealed, START, useLanding, useReplay, viewGame, type GameView } from './variantView';

interface Props {
  id: string;
  onReview: (game: SiteGame) => void;
  onExit: () => void;
  /** Another game against the same player has begun. */
  onRematch: (id: string) => void;
}

/** A live game on Lichess. Lichess keeps the score and the clocks; this follows along and sends moves. */
export function Online({ id, onReview, onExit, onRematch }: Props) {
  const [game, setGame] = useState<OnlineGame | null>(null);
  const [connected, setConnected] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<OnlineGame | null>(null);
  const [heard, setHeard] = useState<ChatLine[]>([]);

  useEffect(() => {
    const ctl = new AbortController();
    keepStream(
      `/api/board/game/stream/${encodeURIComponent(id)}`,
      (msg) => {
        const line = chatLine(msg);
        if (line) return setHeard((all) => [...all, line]);
        const next = onGameMessage(latest.current, msg, Date.now());
        latest.current = next;
        setGame(next);
        if (!next) return;
        if (isLive(next.state)) markLive(id, next.state.time.w + next.state.time.b);
        else clearLive(id);
      },
      {
        signal: ctl.signal,
        onLine: setConnected,
        finished: () => !!latest.current && !isLive(latest.current.state),
        onError: (e) => {
          if (e.status === 404) clearLive(id);
          setError(e.status === 404 ? 'Lichess can’t find this game.' : e.message);
        },
      },
    );
    return () => ctl.abort();
  }, []);

  const known = game && game.variant in ONLINE_VARIANTS;
  if (error || !game || !known)
    return (
      <div class="card online-loading" role="status">
        {error ? <p class="error">{error}</p> : game ? <p>Ply doesn’t know this kind of chess.</p> : <p class="muted">Opening your game…</p>}
        <div class="play-actions">
          {(error || game) && (
            <a class="btn btn-primary" href={gameUrl(id)} target="_blank" rel="noopener noreferrer">
              Open it on Lichess ↗
            </a>
          )}
          <button class="btn" onClick={onExit}>
            Back
          </button>
        </div>
      </div>
    );
  return <LiveGame game={game} heard={heard} connected={connected} onReview={onReview} onExit={onExit} onRematch={onRematch} />;
}

/** Re-render every so often while something is counting down. */
function useNow(everyMs: number | null): number {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!everyMs) return;
    const timer = setInterval(() => tick((n) => n + 1), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return Date.now();
}

function Clock({ state, color }: { state: GameState; color: Color }) {
  const running = runningClock(state) === color;
  const now = useNow(running ? 100 : null);
  const ms = timeLeft(state, color, now);
  return (
    <span class={`game-clock ${running ? 'running' : ''} ${ms < 20_000 ? 'low' : ''}`} role="timer">
      {clockText(ms)}
    </span>
  );
}

/** When to ask for the new ratings after a game: Lichess can need a moment to work them out. */
const RATING_WAITS_MS = [400, 1500, 3000, 6000];

/** How a rated game changed both ratings. Undefined while waiting, null if there is nothing to tell. */
function useRatingChange(id: string, wanted: boolean): Record<Color, number> | null | undefined {
  const [change, setChange] = useState<Record<Color, number> | null | undefined>(undefined);
  useEffect(() => {
    if (!wanted) return;
    const ctl = new AbortController();
    (async () => {
      for (const wait of RATING_WAITS_MS) {
        await new Promise((r) => setTimeout(r, wait));
        if (ctl.signal.aborted) return;
        const got = await fetchRatingChange(id, ctl.signal).catch(() => null);
        if (ctl.signal.aborted) return;
        if (got) return setChange(got);
      }
      setChange(null);
    })();
    return () => ctl.abort();
  }, [id, wanted]);
  return change;
}

const Diff = ({ by }: { by: number }) => <span class={`rating-diff ${by > 0 ? 'up' : by < 0 ? 'down' : ''}`}>{signed(by)}</span>;

function LiveGame({ game, heard, connected, onReview, onExit, onRematch }: Omit<Props, 'id'> & { game: OnlineGame; heard: ChatLine[]; connected: boolean }) {
  const { state } = game;
  const you: Color = game.players.b.id && game.players.b.id === lichessUser()?.id ? 'b' : 'w';
  const them: Color = you === 'w' ? 'b' : 'w';
  const rival = game.players[them];
  const boardColor = you === 'w' ? 'white' : 'black';
  const variant = variantById(ONLINE_VARIANTS[game.variant]);

  /** Your move, shown right away while Lichess is still hearing about it. */
  const [sent, setSent] = useState<{ at: number; uci: string } | null>(null);
  const [premoveReset, setPremoveReset] = useState(0);
  const [confirmResign, setConfirmResign] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [orientation, setOrientation] = useState<'white' | 'black'>(boardColor);

  const played = state.moves.join(' ');
  const pending = sent && sent.at === state.moves.length ? sent.uci : null;
  const moves = useMemo(() => (pending ? [...state.moves, pending] : state.moves), [played, pending]);
  const count = useRef(state.moves.length);
  useEffect(() => {
    // A move was taken back.
    if (state.moves.length < count.current) setPremoveReset((n) => n + 1);
    count.current = state.moves.length;
    setSent(null);
  }, [played]);

  const lastView = useRef<GameView | null>(null);
  const view = useMemo(() => {
    try {
      return (lastView.current = viewGame(moves, variant));
    } catch {
      return null; // Lichess allowed something Ply's rules don't know.
    }
  }, [moves]);
  const { fen, plies, turn, variantGame, ucis, dests, isPromotion } = view ?? lastView.current ?? viewGame([], variant);
  const { landed, meteor } = useLanding(variantGame, moves);

  const result = onlineResult(game, you);
  useEffect(() => {
    if (result && !result.aborted) countGame(`o${game.id}`, state.moves.length, state.status === 'mate' || state.status === 'variantEnd');
    if (result?.winner === you) addFeat(ONLINE_WIN);
  }, [!!result]);
  useAwake(!result, moves.length);
  const counts = !!result && !result.aborted && game.rated;
  const change = useRatingChange(game.id, counts);
  const myRating = game.players[you].rating;
  const yourTurn = !result && !!view && turn === you && !pending;
  const canReplay = !!variant && !!result && plies.length > 0;
  const { at, goTo } = useReplay(canReplay, plies.length);
  const shown = canReplay ? plies[at - 1] : plies[plies.length - 1];
  const startFen = variant?.startFen ?? START;
  const material = materialOf(startFen, landed ? toFen(landed) : (shown?.fenAfter ?? startFen));
  const flip = () => setOrientation((o) => (o === 'white' ? 'black' : 'white'));

  const waitingFor = game.gone || (state.firstMoveBy && !result);
  const now = useNow(waitingFor ? 500 : null);
  const seconds = (t: number) => Math.max(0, Math.ceil((t - now) / 1000));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === 'f' || e.key === 'F') flip();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Noticeable from another tab.
  useEffect(() => {
    if (!yourTurn) return;
    const title = document.title;
    document.title = '● Your move';
    return () => {
      document.title = title;
    };
  }, [yourTurn]);

  const act = async (action: string) => {
    setProblem(null);
    try {
      await post(`/api/board/game/${game.id}/${action}`);
    } catch (e) {
      setProblem((e as Error).message);
    }
  };

  const move = async (uci: string) => {
    if (!yourTurn || !ucis.includes(uci)) return;
    setProblem(null);
    setConfirmResign(false);
    setSent({ at: state.moves.length, uci });
    try {
      await post(`/api/board/game/${game.id}/move/${uci}`);
    } catch (e) {
      // Put the piece back. (If the move did get through, Lichess will still announce it.)
      setSent(null);
      setPremoveReset((n) => n + 1);
      setProblem(`Your move didn’t go through. ${(e as Error).message}`);
    }
  };

  const review = async () => {
    setProblem(null);
    setOpening(true);
    try {
      onReview(await fetchLichessGame(game.id));
    } catch (e) {
      setProblem((e as Error).message);
      setOpening(false);
    }
  };

  const outcome = result && (result.winner === null ? 'draw' : result.winner === you ? 'win' : 'loss');
  const kind = `${variant ? `${variant.name} · ` : ''}${game.clock ? `${game.clock.initial / 60000}+${game.clock.increment / 1000}` : 'No clock'} · ${game.rated ? 'rated' : 'casual'}`;

  const bar = (c: Color) => {
    const p = game.players[c];
    return (
      <div class={`play-player friend-player ${!result && turn === c ? 'to-move' : ''}`}>
        <span class={`you-avatar piece-dot-${c}`} aria-hidden="true" />
        <div class="player-id">
          <span class="player-name">
            {p.title && <span class="player-title">{p.title}</span>} {p.name}
          </span>
          <span class="player-rating">
            {p.rating ?? (c === 'w' ? 'White' : 'Black')}
            {change && <Diff by={change[c]} />}
            <Captured material={material} color={c} />
          </span>
        </div>
        {game.clock && <Clock state={state} color={c} />}
      </div>
    );
  };
  const bottom: Color = orientation === 'white' ? 'w' : 'b';

  const begun = state.moves.length >= 2;
  return (
    <div class="play">
      <section class="board-col">
        {bar(bottom === 'w' ? 'b' : 'w')}
        <div class="board-row">
          <Board
            // Until the bang it is never your turn, so premoves still queue.
            fen={landed ? boardFen({ ...landed, turn: them }) : canReplay ? revealed(shown?.fenAfter ?? startFen) : fen}
            orientation={orientation}
            lastMove={shown ? [shown.from, shown.to] : undefined}
            arrows={[]}
            inCheck={!landed && !!shown && /[+#]/.test(shown.san)}
            mate={!landed && !!shown && shown.san.endsWith('#')}
            plyKey={canReplay ? at : moves.length}
            promotions={variant && ['q', variant.knight, 'r', 'b']}
            booms={landed ? undefined : booms(variantGame, shown, variant)}
            meteor={meteor}
            movable={{
              // Stays yours while the other side thinks, so moves made then become premoves.
              color: result || !view ? undefined : boardColor,
              dests: yourTurn && !landed ? dests : new Map(),
              premove: true,
              game: true,
              premoveReset,
              isPromotion,
              onMove: move,
            }}
          />
        </div>
        {bar(bottom)}
        {canReplay && <ReplayControls at={at} length={plies.length} goTo={goTo} />}
      </section>

      <section class="side">
        <div class={`card play-status ${outcome ? 'outcome-' + outcome : ''}`} aria-live="polite">
          {result ? (
            <>
              <span class="play-result">{result.aborted ? 'Game called off' : outcome === 'win' ? 'You won!' : outcome === 'loss' ? `${rival.name} won` : 'Draw'}</span>
              <span class="muted">{result.text}</span>
              {counts && change !== null && (
                <span class="rating-change">
                  {change && myRating ? (
                    <>
                      <Diff by={change[you]} />
                      <span>
                        {game.speed[0]?.toUpperCase() + game.speed.slice(1)} rating: {myRating} → <strong>{myRating + change[you]}</strong>
                      </span>
                    </>
                  ) : (
                    <span class="muted">Getting your new rating…</span>
                  )}
                </span>
              )}
              {counts && change === null && <span class="muted">Lichess hasn’t shared your new rating yet. It’ll be on your profile there.</span>}
              {!result.aborted && !game.rated && <span class="muted">Casual game, so your rating stays the same.</span>}
              <div class="play-actions">
                {!variant && !result.aborted && state.moves.length > 0 && (
                  <button class="btn btn-primary" onClick={review} disabled={opening}>
                    {opening ? 'Opening…' : 'Review this game'}
                  </button>
                )}
                <button class="btn" onClick={onExit}>
                  New game
                </button>
                <a class="btn btn-ghost" href={gameUrl(game.id)} target="_blank" rel="noopener noreferrer">
                  Lichess ↗
                </a>
              </div>
              {rival.id && <OnlineRematch game={game} you={you} onStart={onRematch} />}
            </>
          ) : (
            <>
              <span class="play-result">{turn === you ? 'Your move' : `${rival.name} is thinking…`}</span>
              <span class="muted">
                You play {you === 'w' ? 'White' : 'Black'} · {kind}
              </span>
              {state.firstMoveBy && (
                <span class="muted">
                  {turn === you ? 'Make your first move' : 'First move due'} within {seconds(state.firstMoveBy)}s, or the game is called off.
                </span>
              )}
            </>
          )}
          {!landed && <BangNews game={variantGame} ply={shown} owner={(c) => (c === you ? { name: 'You', own: 'your' } : { name: rival.name, own: `${rival.name}’s` })} bad={(c) => c === you} />}
          {!result && !connected && <strong class="boom-text">Connection lost. Reconnecting…</strong>}
          {!result && !view && (
            <strong class="boom-text">
              Ply can’t show this position. <a href={gameUrl(game.id)}>Continue on Lichess</a>
            </strong>
          )}
          {problem && (
            <p class="error" role="alert">
              {problem}
            </p>
          )}
        </div>

        {!result && state.draw[them] && (
          <div class="card online-offer">
            <span>{rival.name} offers a draw.</span>
            <button class="btn btn-primary" onClick={() => act('draw/yes')}>
              Accept
            </button>
            <button class="btn" onClick={() => act('draw/no')}>
              Decline
            </button>
          </div>
        )}
        {!result && state.takeback[them] && (
          <div class="card online-offer">
            <span>{rival.name} wants to take back a move.</span>
            <button class="btn" onClick={() => act('takeback/yes')}>
              Allow
            </button>
            <button class="btn" onClick={() => act('takeback/no')}>
              Decline
            </button>
          </div>
        )}
        {!result && game.gone && (
          <div class="card online-offer">
            {seconds(game.gone.claimAt) > 0 ? (
              <span>
                {rival.name} left. You can claim the win in {seconds(game.gone.claimAt)}s.
              </span>
            ) : (
              <>
                <span>{rival.name} left the game.</span>
                <button class="btn btn-primary" onClick={() => act('claim-victory')}>
                  Claim win
                </button>
                <button class="btn" onClick={() => act('claim-draw')}>
                  Call it a draw
                </button>
              </>
            )}
          </div>
        )}

        {rival.id && <OnlineChat gameId={game.id} heard={heard} rival={rival} live={!result} connected={connected} />}

        <div class="card moves-card">
          <MoveList plies={plies} moves={[]} current={canReplay ? at : plies.length} onSelect={canReplay ? goTo : () => undefined} badges={false} />
          {!plies.length && <p class="muted play-empty">{you === 'w' ? 'You move first. Good luck!' : `${rival.name} moves first.`}</p>}
        </div>

        <div class="play-buttons">
          {!result &&
            (!begun ? (
              <button class="btn" onClick={() => act('abort')}>
                Call off
              </button>
            ) : (
              <>
                <button class="btn" disabled={state.draw[you]} onClick={() => act('draw/yes')}>
                  {state.draw[you] ? 'Draw offered' : 'Offer draw'}
                </button>
                {confirmResign ? (
                  <button
                    class="btn btn-danger"
                    onClick={() => {
                      setConfirmResign(false);
                      act('resign');
                    }}
                    onBlur={() => setConfirmResign(false)}
                  >
                    Confirm resign
                  </button>
                ) : (
                  <button class="btn" onClick={() => setConfirmResign(true)}>
                    Resign
                  </button>
                )}
              </>
            ))}
          <button class="btn" onClick={flip} title="Flip board (F)">
            Flip
          </button>
          <button class="btn" onClick={openBoardSettings}>
            Board
          </button>
        </div>
      </section>
    </div>
  );
}
