import { useEffect, useMemo, useState } from 'preact/hooks';
import { personaById } from '../config/personas';
import { BOT_MIN_THINK_MS, botLevel, HINT } from '../config/play';
import { getInteractiveEngine } from '../engine/interactive';
import { variantEngine, type EngineFlavor } from '../engine/pool';
import { fogGuesses, VARIANT_MAX_THINK_MS } from '../config/variants';
import { variantOf, type CustomSetup } from '../lib/custom';
import { searchMs, thinkMs, timeoutResult, type GameClock } from '../lib/clock';
import { variantFeat } from '../lib/badges';
import { pickBotMove } from '../lib/botpick';
import { isBeaten, isOpen, nextRival, rematchesOpen } from '../lib/ladder';
import { addWin, moodOf, pickPersonaMove, situation, type Trophies } from '../lib/persona';
import { foggedSan, foggedView, guessPosition, vote } from '../lib/fog';
import { appendUserMove, describeResult, resignation, type PlayResult } from '../lib/play';
import { uciToSan, type Ply } from '../lib/pgn';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { searchWithSnails, snailPlan } from '../lib/snail';
import { disguise, parseFen, squareIndex, squareName, toFen } from '../lib/variantRules';
import { Captured } from './Captured';
import { foggedMaterial, materialOf } from '../lib/captured';
import { BangNews, boardFen, booms, PIECE_NAMES, ReplayControls, revealed, RouletteCount, snailState, START, useLanding, useReplay, viewGame, withLuck } from './variantView';
import { useAwake } from './awake';
import { Board } from './Board';
import { ClockFace, useGameClock } from './clock';
import { CopyGame } from './CopyGame';
import { countGame } from './daily';
import { addFeat } from './feats';
import { playedSource } from './gameSource';
import { ShareGif } from './ShareGif';
import { MoveList } from './MoveList';
import { LadderPath } from './LadderPath';
import { PersonaFace } from './PersonaFace';
import type { GameSource } from './Review';
import { isTyping } from './theme';
import { openBoardSettings } from './BoardSettings';

/** A game against the bot, as saved in localStorage after every move. */
export interface SavedGame {
  color: Color;
  level: number;
  moves: string[];
  resigned: boolean;
  /** One of the opponents with a personality (normal chess only); plays instead of the level. */
  persona?: string;
  /** You took a move back at some point. */
  tookBack?: boolean;
  /** Got a hint at least once. */
  hinted?: boolean;
  startedAt: number;
  clock?: GameClock;
  /** Whose time ran out. */
  timeout?: Color;
  /** Variant id; normal chess when missing. */
  variant?: string;
  /** Starting position, if the variant deals a new one each game. */
  startFen?: string;
  /** The playground: this game's own pieces and rules, instead of a variant from the list. */
  custom?: CustomSetup;
}

export const SAVED_GAME_KEY = 'playGame';
export const SAVED_VARIANT_KEY = 'variantGame';
export const TROPHIES_KEY = 'personaWins';

interface Props {
  initial: SavedGame;
  flavor: EngineFlavor;
  onReview: (source: GameSource) => void;
  onNewGame: () => void;
  /** Straight on to the next character. */
  onNext: (persona: string) => void;
  /** The same game again, from the start. */
  onRematch: () => void;
}

/** How a saved game ended, if it did. */
export function playResult(g: Pick<SavedGame, 'resigned' | 'timeout' | 'color'>, view: { result: PlayResult | null; fen: string }): PlayResult | null {
  return g.resigned ? resignation(g.color) : g.timeout ? timeoutResult(view.fen, g.timeout) : view.result;
}

export const loadTrophies = () => load<Trophies>(TROPHIES_KEY, {});
const COUNTED_KEY = 'personaCounted';

/** What to announce about secret queens: one exposed by the last move, and at the end which pawns they were. */
function secretQueenNews(last: Ply | undefined, you: Color, startFen: string | null | undefined): string[] {
  const news: string[] = [];
  const has = (fen: string, c: Color) => fen.split(' ')[0].includes(c === 'w' ? 'S' : 's');
  for (const c of ['w', 'b'] as const) {
    if (!last || !has(last.fenBefore, c) || has(last.fenAfter, c)) continue;
    const taken = last.color !== c;
    if (c === you) news.push(taken ? '👑 Stockfish just took your secret queen!' : '👑 Your secret queen is out!');
    else news.push(taken ? '👑 That pawn was Stockfish’s secret queen!' : '👑 That was no pawn: Stockfish’s secret queen!');
  }
  if (startFen) {
    const file = (c: Color) => 'abcdefgh'[parseFen(startFen, { knight: 'n' }).board.findIndex((x) => x?.secret && x.color === c) % 8];
    news.push(`👑 Secret queens: your ${file(you)}-pawn, Stockfish’s ${file(you === 'w' ? 'b' : 'w')}-pawn.`);
  }
  return news;
}

const pieceOn = (fen: string, square: string): string => {
  const piece = parseFen(fen, { knight: 'n' }).board[squareIndex(square)];
  return piece ? PIECE_NAMES[piece.type] : 'piece';
};

/** Is this saved game still going? False if it is over, never started, or corrupt. */
export function isUnfinished(g: SavedGame | null): g is SavedGame {
  try {
    if (!g || g.resigned || g.timeout || !Array.isArray(g.moves) || !g.moves.length) return false;
    const variant = variantOf(g);
    if (g.variant && !variant) return false;
    return !viewGame(g.moves, variant, g.startFen).result;
  } catch {
    return false;
  }
}

export function Play({ initial, flavor, onReview, onNewGame, onNext, onRematch }: Props) {
  const [moves, setMoves] = useState<string[]>(initial.moves);
  const [resigned, setResigned] = useState(initial.resigned);
  const [flagged, setFlagged] = useState<Color | undefined>(initial.timeout);
  const [thinking, setThinking] = useState(false);
  const [premoveReset, setPremoveReset] = useState(0);
  const [confirmResign, setConfirmResign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Who the win just unlocked. */
  const [news, setNews] = useState<string | null>(null);
  /** This win took you further up the ladder. */
  const [climbed, setClimbed] = useState(false);
  const [orientation, setOrientation] = useState<'white' | 'black'>(initial.color === 'w' ? 'white' : 'black');
  const [tookBack, setTookBack] = useState(!!initial.tookBack);
  const [hinted, setHinted] = useState(!!initial.hinted);
  /** For the position after `at` moves; first only the piece, then its move. */
  const [hint, setHint] = useState<{ at: string[]; uci: string | null; shown: boolean } | null>(null);
  const level = botLevel(initial.level);
  const persona = initial.variant ? undefined : personaById(initial.persona);
  const bot = persona?.name ?? 'Stockfish';
  const you = initial.color;
  const [variant] = useState(() => variantOf(initial));
  const engine = variant?.engine === 'fairy' ? variantEngine(variant.engineId ?? variant.id) : flavor;

  const view = useMemo(() => viewGame(moves, variant, initial.startFen), [moves]);
  const { fen, plies, turn, variantGame } = view;
  const { landed, meteor, show } = useLanding(variantGame, moves);
  const result = playResult({ resigned, timeout: flagged, color: you }, view);
  useAwake(!result, moves.length);
  const last = plies[plies.length - 1];
  // After a variant game, step through it with nothing hidden (0 = the start).
  const canReplay = !!variant && !!result && plies.length > 0;
  const { at, goTo, reset: resetReplay } = useReplay(canReplay, plies.length);
  const replayed = canReplay ? plies[at - 1] : undefined;
  /** The move that led to the position on the board. */
  const shown = canReplay ? replayed : last;
  // Your side of the fog; it lifts when the game is over.
  const fogged = useMemo(() => (variant?.fog && variantGame && !result ? foggedView(variantGame.position, you) : null), [view, !!result]);
  const hidden = fogged && [...fogged.hidden].map(squareName);
  const shownPlies = useMemo(() => (fogged ? plies.map((p) => ({ ...p, san: foggedSan(p, you, variant!) })) : plies), [fogged, plies]);
  // Where Stockfish took a piece is no secret, even in the fog.
  const lastMove = shown && [shown.from, shown.to].filter((s) => !hidden?.includes(s) || (s === shown.to && !!shown.captured));

  // The first move is free.
  const running = result || !moves.length ? null : turn;
  const keep = () => save(variant ? SAVED_VARIANT_KEY : SAVED_GAME_KEY, { ...initial, moves, resigned, tookBack, hinted, clock: clock.current, timeout: flagged } satisfies SavedGame);
  const clock = useGameClock(initial.clock, { running, audible: (c) => c === you, onFlag: setFlagged, onSave: keep });
  useEffect(keep, [moves, resigned, tookBack, hinted, flagged]);

  // Beaten: once for each game.
  useEffect(() => {
    if (!persona || result?.winner !== you || load(COUNTED_KEY, 0) === initial.startedAt) return;
    save(COUNTED_KEY, initial.startedAt);
    const before = loadTrophies();
    const after = addWin(before, persona.id, tookBack || hinted);
    save(TROPHIES_KEY, after);
    const next = nextRival(after);
    if (!isBeaten(before, persona)) {
      setClimbed(!load('playAnyone', false));
      setNews(!rematchesOpen(before) && rematchesOpen(after) ? 'You climbed the whole ladder! Now everyone wants a rematch, and they’ve practiced.' : isOpen(before, next) ? null : `${next.name} is unlocked!`);
    }
  }, [!!result]);
  useEffect(() => {
    if (result) countGame(`p${initial.startedAt}`, moves.length, !resigned && !flagged);
    if (variant && result?.winner === you) addFeat(variantFeat(variant.id));
  }, [!!result]);

  // Stockfish's turn.
  useEffect(() => {
    if (result || turn === you) {
      setThinking(false);
      return;
    }
    let live = true;
    const started = performance.now();
    setThinking(true);
    setError(null);
    const time = clock.current;
    // On the clock, everyone thinks at their own pace.
    const think = time ? thinkMs(time, turn, persona?.style, view.ucis.length, Math.random) : BOT_MIN_THINK_MS;
    const maxMs = time && searchMs(time.left[turn]);
    const guesses = variant?.fog ? fogGuesses(level.level) : 1;
    const choose = async (): Promise<string | null> => {
      if (persona) {
        const res = await getInteractiveEngine(engine).search({ startFen: START, moves, depth: persona.depth, multiPv: persona.multiPv, maxMs });
        if (!live || !res) return null;
        const { before, last } = situation(moves);
        return pickPersonaMove(res.lines, persona, before, last, Math.random);
      }
      // (Weighing hundreds of moves against the snails would take too long; the engine still sees them coming.)
      if (variant?.snails && variantGame && variantGame.legal.length <= 120) {
        const { position, since } = variantGame;
        const lines = await searchWithSnails(position, level.depth, level.multiPv, async (s) => {
          const res = await getInteractiveEngine(engine).search({ startFen: since.fen, moves: [], ...s, maxMs: VARIANT_MAX_THINK_MS / 2 });
          return live && res ? res.lines : null;
        });
        return lines && pickBotMove(lines, level, snailPlan(position).moves, Math.random);
      }
      const picks: string[] = [];
      for (let i = 0; i < guesses; i++) {
        // In the fog Stockfish gets a guess made from what its own pieces have seen, never the real board.
        const guess = variant?.fog && toFen(guessPosition(variant.startFen, plies, turn, variant, Math.random));
        const res = await getInteractiveEngine(engine).search({
          startFen: guess || (variantGame ? disguise(variantGame.since.fen, turn) : START),
          moves: guess ? [] : (variantGame?.since.moves ?? moves),
          depth: level.depth,
          multiPv: level.multiPv,
          maxMs: variant?.engine === 'fairy' ? VARIANT_MAX_THINK_MS / guesses : maxMs,
        });
        if (!live || !res) return null;
        picks.push(pickBotMove(res.lines, level, view.ucis, Math.random));
      }
      return vote(picks);
    };
    choose()
      .then(async (move) => {
        if (!live || !move) return;
        const uci = withLuck(move, variant, variantGame);
        const wait = Math.max(show, think) - (performance.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        if (live) setMoves((m) => [...m, uci]);
      })
      .catch((e: Error) => live && setError(`Stockfish stopped: ${e.message}`))
      .finally(() => live && setThinking(false));
    return () => {
      live = false;
      getInteractiveEngine(engine).cancel();
    };
  }, [moves, resigned, flagged]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === 'f' || e.key === 'F') setOrientation((o) => (o === 'white' ? 'black' : 'white'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const yourMoveIndexes = moves.map((_, i) => i).filter((i) => (i % 2 === 0 ? 'w' : 'b') === you);
  const canTakeBack = !resigned && !flagged && yourMoveIndexes.length > 0;
  const takeBack = () => {
    const lastYours = yourMoveIndexes[yourMoveIndexes.length - 1];
    if (lastYours === undefined) return;
    getInteractiveEngine(engine).cancel();
    setThinking(false);
    setTookBack(true);
    setMoves(moves.slice(0, lastYours));
    setPremoveReset((n) => n + 1);
    resetReplay();
  };

  const tip = !result && hint?.at === moves ? hint : null;
  const askHint = async () => {
    if (tip?.uci) return setHint({ ...tip, shown: true });
    setHint({ at: moves, uci: null, shown: false });
    try {
      const res = await getInteractiveEngine(engine).search({ startFen: START, moves, depth: HINT.depth, multiPv: 1, maxMs: HINT.maxMs });
      const uci = res?.lines[0]?.pv[0] ?? null; // null when you moved in the meantime
      setHint((h) => (h?.at === moves ? (uci ? { ...h, uci } : null) : h));
    } catch (e) {
      setHint(null);
      setError(`No hint this time: ${(e as Error).message}`);
    }
  };
  // It only counts as help once you have seen it.
  useEffect(() => {
    if (tip?.uci) setHinted(true);
  }, [!!tip?.uci]);
  const tipPiece = tip?.uci && pieceOn(fen, tip.uci.slice(0, 2));

  const source = () => playedSource({ moves, result, startedAt: initial.startedAt, color: you, level: initial.level, persona: persona?.id });
  const review = () => onReview(source());

  // From the position alone: the 'thinking' flag clears a render after Stockfish's move lands, and a premove must fire on that first render.
  const yourTurn = !result && turn === you;
  const boardColor = you === 'w' ? 'white' : 'black';
  const next = persona && result?.winner === you ? nextRival(loadTrophies()) : undefined;
  const outcome = result ? (result.winner === null ? 'draw' : result.winner === you ? 'win' : 'loss') : null;

  const losses = (c: Color) => variant?.roulette && <RouletteCount moves={moves.slice(0, canReplay ? at : undefined)} color={c} />;
  // What is left on the board shown (while a piece is about to blow up, that is still there).
  const startFen = initial.startFen ?? variant?.startFen ?? START;
  const shownFen = landed ? toFen(landed) : (shown?.fenAfter ?? startFen);
  const material = fogged ? foggedMaterial(startFen, shownFen, plies, you) : materialOf(startFen, shownFen);
  const secretNews = variant?.secretQueen ? secretQueenNews(shown, you, result && initial.startFen) : [];
  // The snails as they stand in the position on the board.
  const snailInfo = snailState(variant, (canReplay ? replayed : last)?.fenAfter ?? initial.startFen ?? variant?.startFen ?? '', !!result);
  const owner = (c: Color) => (c === you ? { name: 'You', own: 'your' } : { name: 'Stockfish', own: 'Stockfish’s' });

  const mood = persona && moodOf(plies, you, result ? result.winner : undefined);
  const opponent = (
    <div class={`play-player play-bot ${thinking ? 'is-thinking' : ''}`}>
      {persona ? <PersonaFace persona={persona} size={40} /> : <span class="bot-avatar" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor" opacity="0.9" />
          <circle cx="9.5" cy="13" r="1.6" fill="#14171c" />
          <circle cx="14.5" cy="13" r="1.6" fill="#14171c" />
          <path d="M12 3.5v3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </span>}
      <div class="player-id">
        <span class="player-name">{bot}</span>
        <span class="player-rating">
          {persona ? persona.title : `Level ${level.level} · ${level.name}`}
          <Captured material={material} color={you === 'w' ? 'b' : 'w'} />
        </span>
      </div>
      {mood && !thinking && (
        <span key={mood + (mood === 'hello' ? '' : plies.length)} class="persona-says">
          {persona.says[mood]}
        </span>
      )}
      <span class="thinking-dots" aria-hidden={!thinking}>
        <i />
        <i />
        <i />
      </span>
      {losses(you === 'w' ? 'b' : 'w')}
      <ClockFace clock={clock.current} color={you === 'w' ? 'b' : 'w'} running={running} />
    </div>
  );

  const youBar = (
    <div class="play-player play-you">
      <span class={`you-avatar piece-dot-${you}`} aria-hidden="true" />
      <div class="player-id">
        <span class="player-name">You</span>
        <span class="player-rating">
          Playing {you === 'w' ? 'White' : 'Black'}
          <Captured material={material} color={you} />
        </span>
      </div>
      {losses(you)}
      <ClockFace clock={clock.current} color={you} running={running} />
    </div>
  );
  const userAtBottom = orientation === boardColor;

  return (
    <div class="play">
      <section class="board-col">
        {userAtBottom ? opponent : youBar}
        <div class="board-row">
          <Board
            // Until the bang it is never your turn, so premoves still queue.
            fen={landed ? boardFen({ ...landed, turn: you === 'w' ? 'b' : 'w' }) : fogged ? boardFen(fogged.position) : canReplay ? revealed(replayed?.fenAfter ?? initial.startFen ?? variant.startFen) : fen}
            orientation={orientation}
            lastMove={lastMove}
            fog={hidden ?? undefined}
            arrows={[]}
            inCheck={!landed && !!shown && /[+#]$/.test(shown.san)}
            mate={!landed && !!shown && shown.san.endsWith('#')}
            plyKey={canReplay ? at : moves.length}
            promotions={variant && (variant.promotions ?? ['q', variant.knight, 'r', 'b'])}
            hint={tip?.uci ? (tip.shown ? [tip.uci.slice(0, 2), tip.uci.slice(2, 4)] : [tip.uci.slice(0, 2)]) : undefined}
            snails={snailInfo?.onBoard}
            booms={landed ? undefined : booms(variantGame, shown, variant)}
            meteor={meteor}
            movable={{
              // Stays yours while Stockfish thinks, so moves made then become premoves.
              color: result ? undefined : boardColor,
              dests: yourTurn && !landed ? view.dests : new Map(),
              premove: true,
              game: true,
              premoveReset,
              isPromotion: view.isPromotion,
              onMove: (uci) => {
                if (resigned || flagged) return;
                if (!variant) setMoves((m) => appendUserMove(m, uci, you));
                else if (yourTurn && view.ucis.includes(uci)) {
                  const shot = withLuck(uci, variant, variantGame);
                  setMoves((m) => (m === moves ? [...m, shot] : m));
                }
              },
            }}
          />
        </div>
        {userAtBottom ? youBar : opponent}
        {canReplay && (
          <ReplayControls at={at} length={plies.length} goTo={goTo} />
        )}
      </section>

      <section class="side">
        <div class={`card play-status ${outcome ? 'outcome-' + outcome : ''}`} aria-live="polite">
          {!landed && <BangNews game={variantGame} ply={shown} owner={owner} bad={(c) => c === you} />}
          {snailInfo?.hunted && turn === you && <strong class="boom-text">🐌 Move your king, or the snail gets it!</strong>}
          {secretNews.map((n) => (
            <strong key={n} class="secret-text">
              {n}
            </strong>
          ))}
          {result ? (
            <>
              <span class="play-result">{outcome === 'win' ? 'You won!' : outcome === 'loss' ? `${bot} won` : 'Draw'}</span>
              <span class="muted">
                {describeResult(result, you, bot)} · {result.result.replace('1/2-1/2', '½–½')}
              </span>
              {persona && outcome === 'win' && <strong class="persona-beaten">✓ {bot} beaten{tookBack || hinted ? '. Now try it without take-backs or hints for a gold ✓' : ' all on your own!'}</strong>}
              {news && <strong class="persona-news">{news}</strong>}
              {climbed && persona && <LadderPath round={persona.of ? 'rematch' : 'first'} trophies={loadTrophies()} />}
              <div class="play-actions">
                {next && next !== persona && (
                  <button class="btn btn-primary" onClick={() => onNext(next.id)}>
                    Play {next.name}
                  </button>
                )}
                {!variant && (
                  <button class={`btn ${next && next !== persona ? '' : 'btn-primary'}`} onClick={review}>
                    Review this game
                  </button>
                )}
                {canReplay && (
                  <button
                    class="btn btn-primary"
                    onClick={() => {
                      goTo(0);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    {variant.fog ? 'Replay without fog' : 'Replay'}
                  </button>
                )}
                {!variant && plies.length > 0 && (
                  <ShareGif orientation={orientation} you={you} game={{ startFen: START, plies, names: { w: you === 'w' ? 'You' : bot, b: you === 'b' ? 'You' : bot }, score: result.result.replace('1/2-1/2', '½–½').replace('-', '–') }} />
                )}
                <button class="btn" onClick={onRematch}>
                  Rematch
                </button>
                <button class={`btn ${variant && !canReplay ? 'btn-primary' : ''}`} onClick={onNewGame}>
                  New game
                </button>
              </div>
              {variant && !canReplay && <span class="muted">Game review only covers normal chess.</span>}
            </>
          ) : (
            <>
              <span class="play-result">{thinking ? `${bot} is thinking…` : turn === you ? 'Your move' : 'Waiting…'}</span>
              {!variant && (
                <button type="button" class="btn btn-sm play-hint" onClick={askHint} disabled={!yourTurn || (!!tip && (!tip.uci || tip.shown))}>
                  {!tip || tip.shown ? 'Hint' : tip.uci ? 'Show the move' : 'Looking…'}
                </button>
              )}
              {tip?.uci ? (
                <span class="play-tip">{tip.shown ? <>Play <strong>{uciToSan(fen, tip.uci)}</strong>.</> : `Look at your ${tipPiece} on ${tip.uci.slice(0, 2)}.`}</span>
              ) : (
                <span class="muted">
                  {variant && `${variant.name} · `}You play {you === 'w' ? 'White' : 'Black'} · {persona ? persona.title : `Level ${level.level} (${level.name})`}
                </span>
              )}
              {snailInfo && <span class="muted">🐌 {snailInfo.clock}</span>}
              {error && <p class="error">{error}</p>}
            </>
          )}
        </div>

        <div class="card moves-card">
          <MoveList plies={shownPlies} moves={[]} current={canReplay ? at : plies.length} onSelect={(n) => canReplay && goTo(n)} badges={false} />
          {!plies.length && <p class="muted play-empty">{you === 'w' ? 'You move first. Good luck!' : `${bot} moves first…`}</p>}
        </div>

        <div class="play-buttons">
          {!variant?.noTakeBack && (
            <button class="btn" onClick={takeBack} disabled={!canTakeBack} title="Undo your last move and the reply">
              Take back
            </button>
          )}
          {!result &&
            (confirmResign ? (
              <button
                class="btn btn-danger"
                onClick={() => {
                  setResigned(true);
                  setConfirmResign(false);
                }}
                onBlur={() => setConfirmResign(false)}
              >
                Confirm resign
              </button>
            ) : (
              <button class="btn" onClick={() => setConfirmResign(true)} disabled={!moves.length}>
                Resign
              </button>
            ))}
          <button class="btn" onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))} title="Flip board (F)">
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
        {!result && !variant && moves.length > 0 && (
          <button class="btn btn-ghost play-review-now" onClick={review}>
            Review the game so far
          </button>
        )}
      </section>
    </div>
  );
}
