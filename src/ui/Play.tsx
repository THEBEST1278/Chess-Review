import { Chess } from 'chess.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { BOT_MIN_THINK_MS, botLevel } from '../config/play';
import { getInteractiveEngine } from '../engine/interactive';
import { variantEngine, type EngineFlavor } from '../engine/pool';
import { fogGuesses, ROULETTE, VARIANT_MAX_THINK_MS, variantById, type Variant } from '../config/variants';
import { pickBotMove } from '../lib/botpick';
import { foggedSan, foggedView, guessPosition, vote } from '../lib/fog';
import { isPromotion, legalDests, legalUcis, replay } from '../lib/explore';
import { appendUserMove, botName, buildPlayPgn, describeResult, detectResult, resignation, type PlayResult } from '../lib/play';
import { gameFingerprint, parseGame, type Ply } from '../lib/pgn';
import { save } from '../lib/storage';
import type { Color } from '../lib/types';
import { searchWithSnails, snailPlan } from '../lib/snail';
import { crawlsIn, disguise, moveUci, parseFen, pullTrigger, replayVariant, snails, squareName, toFen, watchSky, type Position, type VariantGame } from '../lib/variantRules';
import { Board } from './Board';
import { MoveList } from './MoveList';
import type { GameSource } from './Review';
import { isTyping } from './theme';
import { openBoardSettings } from './BoardSettings';

/** A game against the bot, as saved in localStorage after every move. */
export interface SavedGame {
  color: Color;
  level: number;
  moves: string[];
  resigned: boolean;
  startedAt: number;
  /** Variant id; normal chess when missing. */
  variant?: string;
  /** Starting position, if the variant deals a new one each game. */
  startFen?: string;
}

export const SAVED_GAME_KEY = 'playGame';
export const SAVED_VARIANT_KEY = 'variantGame';
const START = new Chess().fen();

interface Props {
  initial: SavedGame;
  flavor: EngineFlavor;
  onReview: (source: GameSource) => void;
  onNewGame: () => void;
}

export function pliesOf(chess: Chess): Ply[] {
  return chess.history({ verbose: true }).map((m, i) => ({
    index: i,
    moveNumber: Math.floor(i / 2) + 1,
    color: m.color,
    san: m.san,
    uci: m.from + m.to + (m.promotion ?? ''),
    from: m.from,
    to: m.to,
    piece: m.piece,
    captured: m.captured,
    promotion: m.promotion,
    fenBefore: m.before,
    fenAfter: m.after,
  }));
}

interface GameView {
  fen: string;
  turn: Color;
  plies: Ply[];
  result: PlayResult | null;
  ucis: string[];
  dests: Map<string, string[]>;
  isPromotion: (from: string, to: string) => boolean;
  variantGame?: VariantGame;
}

/** The board draws frogs and wildebeests in place of knights, secret queens as pawns, and snails by itself. */
const drawable = (fen: string) => disguise(fen).replace(/^\S+/, (rows) => rows.replace(/f/g, 'n').replace(/F/g, 'N').replace(/w/g, 'n').replace(/W/g, 'N').replace(/l/gi, '1'));
const boardFen = (p: Position) => drawable(toFen(p));
/** For when the game is over: secret queens drawn as queens. */
const revealed = (fen: string) => drawable(fen.replace(/^\S+/, (rows) => rows.replace(/s/g, 'q').replace(/S/g, 'Q')));

const PIECE_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
/** How long an exploding piece stands on its new square first. */
const FUSE_MS = 350;
/** How long a meteor takes to fall (as in board.css). */
const METEOR_FALL_MS = 700;
/** How long the explosion gets before Stockfish replies. */
const BANG_MS = 800;

function viewGame(moves: string[], variant: Variant | undefined, startFen = variant?.startFen): GameView {
  if (!variant || !startFen) {
    const chess = replay(START, moves);
    const fen = chess.fen();
    return {
      fen,
      turn: chess.turn(),
      plies: pliesOf(chess),
      result: detectResult(chess),
      ucis: legalUcis(fen),
      dests: legalDests(fen),
      isPromotion: (from, to) => isPromotion(fen, from, to),
    };
  }
  const game = replayVariant(startFen, moves, variant);
  const dests = new Map<string, string[]>();
  for (const m of game.legal) {
    const from = squareName(m.from);
    dests.set(from, [...(dests.get(from) ?? []), squareName(m.to)]);
  }
  const ucis = game.legal.map(moveUci);
  return {
    fen: boardFen(game.position),
    turn: game.position.turn,
    plies: game.plies,
    result: game.result,
    ucis,
    dests,
    isPromotion: (from, to) => ucis.includes(`${from}${to}q`),
    variantGame: game,
  };
}

/** "a pawn, a queen and 2 rooks" */
function listPieces(types: string[]): string {
  const parts = [...new Set(types)].map((t) => {
    const n = types.filter((x) => x === t).length;
    return n === 1 ? `a ${PIECE_NAMES[t]}` : `${n} ${PIECE_NAMES[t]}s`;
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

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

/** Is this saved game still going? False if it is over, never started, or corrupt. */
export function isUnfinished(g: SavedGame | null): g is SavedGame {
  try {
    if (!g || g.resigned || !Array.isArray(g.moves) || !g.moves.length) return false;
    const variant = variantById(g.variant);
    if (g.variant && !variant) return false;
    return !viewGame(g.moves, variant, g.startFen).result;
  } catch {
    return false;
  }
}

export function Play({ initial, flavor, onReview, onNewGame }: Props) {
  const [moves, setMoves] = useState<string[]>(initial.moves);
  const [resigned, setResigned] = useState(initial.resigned);
  const [thinking, setThinking] = useState(false);
  const [premoveReset, setPremoveReset] = useState(0);
  const [confirmResign, setConfirmResign] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orientation, setOrientation] = useState<'white' | 'black'>(initial.color === 'w' ? 'white' : 'black');
  const level = botLevel(initial.level);
  const you = initial.color;
  const variant = variantById(initial.variant);
  const engine = variant?.engine === 'fairy' ? variantEngine(variant.id) : flavor;

  const view = useMemo(() => viewGame(moves, variant, initial.startFen), [moves]);
  const { fen, plies, turn, variantGame } = view;
  /** Let chance have its say: does the moved piece explode, does a meteor fall? */
  const fire = (uci: string) => {
    if (!variantGame) return uci;
    return variant?.roulette ? pullTrigger(variantGame, uci, Math.random) : variant?.meteors ? watchSky(variantGame, uci, Math.random) : uci;
  };
  // A piece lands first, then things blow up (not replayed when a saved game opens).
  const fuse = variant?.meteors ? METEOR_FALL_MS : FUSE_MS;
  const [detonated, setDetonated] = useState(moves.length);
  const landed = detonated === moves.length ? null : (variantGame?.landed ?? null);
  useEffect(() => {
    const timer = setTimeout(() => setDetonated(moves.length), fuse);
    return () => clearTimeout(timer);
  }, [moves]);
  const result = resigned ? resignation(you) : view.result;
  const last = plies[plies.length - 1];
  // After a variant game, step through it with nothing hidden (0 = the start).
  const canReplay = !!variant && !!result && plies.length > 0;
  const [replayAt, setReplayAt] = useState(Infinity);
  const at = Math.min(replayAt, plies.length);
  const goTo = (n: number) => setReplayAt(Math.max(0, Math.min(plies.length, n)));
  /** Relative to the latest position, so quick key presses all count. */
  const step = (by: number) => setReplayAt((r) => Math.max(0, Math.min(plies.length, Math.min(r, plies.length) + by)));
  const replayed = canReplay ? plies[at - 1] : undefined;
  /** The move that led to the position on the board. */
  const shown = canReplay ? replayed : last;
  const blast = (!landed && shown && variantGame?.blasts[shown.index]) || undefined;
  // Your side of the fog; it lifts when the game is over.
  const fogged = useMemo(() => (variant?.fog && variantGame && !result ? foggedView(variantGame.position, you) : null), [view, !!result]);
  const hidden = fogged && [...fogged.hidden].map(squareName);
  const shownPlies = useMemo(() => (fogged ? plies.map((p) => ({ ...p, san: foggedSan(p, you, variant!) })) : plies), [fogged, plies]);
  // Where Stockfish took a piece is no secret, even in the fog.
  const lastMove = shown && [shown.from, shown.to].filter((s) => !hidden?.includes(s) || (s === shown.to && !!shown.captured));

  useEffect(() => {
    save(variant ? SAVED_VARIANT_KEY : SAVED_GAME_KEY, { ...initial, moves, resigned } satisfies SavedGame);
  }, [moves, resigned]);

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
    const guesses = variant?.fog ? fogGuesses(level.level) : 1;
    const choose = async (): Promise<string | null> => {
      if (variant?.snails && variantGame) {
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
          maxMs: variant?.engine === 'fairy' ? VARIANT_MAX_THINK_MS / guesses : undefined,
        });
        if (!live || !res) return null;
        picks.push(pickBotMove(res.lines, level, view.ucis, Math.random));
      }
      return vote(picks);
    };
    choose()
      .then(async (move) => {
        if (!live || !move) return;
        const uci = fire(move);
        const wait = (variantGame?.landed ? fuse + BANG_MS : BOT_MIN_THINK_MS) - (performance.now() - started);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        if (live) setMoves((m) => [...m, uci]);
      })
      .catch((e: Error) => live && setError(`Stockfish stopped: ${e.message}`))
      .finally(() => live && setThinking(false));
    return () => {
      live = false;
      getInteractiveEngine(engine).cancel();
    };
  }, [moves, resigned]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === 'f' || e.key === 'F') setOrientation((o) => (o === 'white' ? 'black' : 'white'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!canReplay) return;
    const keys: Record<string, () => void> = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Home: () => goTo(0), End: () => goTo(plies.length) };
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target) || !(e.key in keys)) return;
      e.preventDefault();
      keys[e.key]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canReplay, plies.length]);

  const yourMoveIndexes = moves.map((_, i) => i).filter((i) => (i % 2 === 0 ? 'w' : 'b') === you);
  const canTakeBack = !resigned && yourMoveIndexes.length > 0;
  const takeBack = () => {
    const lastYours = yourMoveIndexes[yourMoveIndexes.length - 1];
    if (lastYours === undefined) return;
    getInteractiveEngine(engine).cancel();
    setThinking(false);
    setMoves(moves.slice(0, lastYours));
    setPremoveReset((n) => n + 1);
    setReplayAt(Infinity);
  };

  const review = () => {
    const pgn = buildPlayPgn({ moves, userColor: you, level, result });
    const date = new Date(initial.startedAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    onReview({
      id: gameFingerprint(parseGame(pgn)),
      pgn,
      white: { name: you === 'w' ? 'You' : botName(level) },
      black: { name: you === 'b' ? 'You' : botName(level) },
      userColor: you,
      subtitle: `vs Stockfish · Level ${level.level} (${level.name}) · ${date}`,
    });
  };

  // From the position alone: the 'thinking' flag clears a render after Stockfish's move lands, and a premove must fire on that first render.
  const yourTurn = !result && turn === you;
  const boardColor = you === 'w' ? 'white' : 'black';
  const outcome = result ? (result.winner === null ? 'draw' : result.winner === you ? 'win' : 'loss') : null;

  const losses = (c: Color) =>
    variant?.roulette &&
    variantGame && (
      <span class="boom-count" title="Pieces lost to explosions">
        💥 {plies.slice(0, canReplay ? at : undefined).filter((p) => p.color === c && p.san.includes('💥')).length}/{ROULETTE.maxPerSide}
      </span>
    );
  const secretNews = variant?.secretQueen ? secretQueenNews(shown, you, result && initial.startFen) : [];
  // The snails as they stand in the position on the board, and when they next move.
  const snailAt = variant?.snails ? parseFen((canReplay ? (replayed?.fenAfter ?? variant.startFen) : last?.fenAfter) ?? variant.startFen, variant) : null;
  const crawlSoon = !!snailAt && !result && crawlsIn(snailAt) === 1;
  const boardSnails = snailAt ? snails(snailAt).map((s) => ({ color: s.color, square: squareName(s.square), next: crawlSoon ? squareName(s.next) : undefined })) : undefined;
  const hunted = crawlSoon && turn === you && snails(snailAt).some((s) => snailAt.board[s.next]?.type === 'k' && snailAt.board[s.next]?.color === you);
  const destroyed = ((!landed && shown && variantGame?.destroyed[shown.index]) || []).filter((c) => c.type !== 'k');
  const lostTo = (c: Color) => listPieces(destroyed.filter((d) => d.color === c).map((d) => d.type));
  const bang = variant?.roulette && blast && shown && `💥 ${shown.color === you ? 'Your' : 'Stockfish’s'} ${PIECE_NAMES[shown.promotion ?? shown.piece]} exploded!`;

  const opponent = (
    <div class={`play-player play-bot ${thinking ? 'is-thinking' : ''}`}>
      <span class="bot-avatar" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="20" height="20">
          <rect x="4" y="7" width="16" height="12" rx="4" fill="currentColor" opacity="0.9" />
          <circle cx="9.5" cy="13" r="1.6" fill="#14171c" />
          <circle cx="14.5" cy="13" r="1.6" fill="#14171c" />
          <path d="M12 3.5v3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </span>
      <div class="player-id">
        <span class="player-name">Stockfish</span>
        <span class="player-rating">
          Level {level.level} · {level.name}
        </span>
      </div>
      <span class="thinking-dots" aria-hidden={!thinking}>
        <i />
        <i />
        <i />
      </span>
      {losses(you === 'w' ? 'b' : 'w')}
    </div>
  );

  const youBar = (
    <div class="play-player play-you">
      <span class={`you-avatar piece-dot-${you}`} aria-hidden="true" />
      <div class="player-id">
        <span class="player-name">You</span>
        <span class="player-rating">Playing {you === 'w' ? 'White' : 'Black'}</span>
      </div>
      {losses(you)}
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
            plyKey={canReplay ? at : moves.length}
            knight={variant?.knight}
            snails={boardSnails}
            explosion={blast}
            bigExplosion={variant?.atomic}
            meteor={landed && variant?.meteors ? (variantGame?.blasts[moves.length - 1] ?? undefined) : undefined}
            movable={{
              // Stays yours while Stockfish thinks, so moves made then become premoves.
              color: result ? undefined : boardColor,
              dests: yourTurn && !landed ? view.dests : new Map(),
              premove: true,
              premoveReset,
              isPromotion: view.isPromotion,
              onMove: (uci) => {
                if (resigned) return;
                if (!variant) setMoves((m) => appendUserMove(m, uci, you));
                else if (yourTurn && view.ucis.includes(uci)) {
                  const shot = fire(uci);
                  setMoves((m) => (m === moves ? [...m, shot] : m));
                }
              },
            }}
          />
        </div>
        {userAtBottom ? youBar : opponent}
        {canReplay && (
          <nav class="controls" aria-label="Replay">
            <button class="btn icon" onClick={() => goTo(0)} disabled={at === 0} title="Start (Home)" aria-label="Start of the game">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M18 5l-8 7 8 7z" /></svg>
            </button>
            <button class="btn icon" onClick={() => goTo(at - 1)} disabled={at === 0} title="Previous (←)" aria-label="Previous move">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5l-8 7 8 7z" /></svg>
            </button>
            <span class="controls-pos">
              {at} / {plies.length}
            </span>
            <button class="btn icon" onClick={() => goTo(at + 1)} disabled={at === plies.length} title="Next (→)" aria-label="Next move">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l8 7-8 7z" /></svg>
            </button>
            <button class="btn icon" onClick={() => goTo(plies.length)} disabled={at === plies.length} title="End (End)" aria-label="End of the game">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M6 5l8 7-8 7z" /></svg>
            </button>
          </nav>
        )}
      </section>

      <section class="side">
        <div class={`card play-status ${outcome ? 'outcome-' + outcome : ''}`} aria-live="polite">
          {bang && <strong class="boom-text">{bang}</strong>}
          {variant?.atomic && blast && (
            <strong class="boom-text">
              💥 {lostTo(you) && `You lost ${lostTo(you)}.`} {lostTo(you === 'w' ? 'b' : 'w') && `Stockfish lost ${lostTo(you === 'w' ? 'b' : 'w')}.`}
            </strong>
          )}
          {variant?.meteors && blast && (
            <strong class={destroyed[0] && destroyed[0].color !== you ? 'secret-text' : 'boom-text'}>
              ☄️ {destroyed[0] ? `A meteor destroyed ${destroyed[0].color === you ? 'your' : 'Stockfish’s'} ${PIECE_NAMES[destroyed[0].type]} on ${blast}!` : `A meteor hit ${blast}. Nothing was there.`}
            </strong>
          )}
          {variant?.snails && destroyed.map((c) => (
            <strong key={c.square} class={c.color === you ? 'boom-text' : 'secret-text'}>
              🐌 A snail crushed {c.color === you ? 'your' : 'Stockfish’s'} {PIECE_NAMES[c.type]}!
            </strong>
          ))}
          {hunted && <strong class="boom-text">🐌 Move your king, or the snail gets it!</strong>}
          {secretNews.map((n) => (
            <strong key={n} class="secret-text">
              {n}
            </strong>
          ))}
          {result ? (
            <>
              <span class="play-result">{outcome === 'win' ? 'You won!' : outcome === 'loss' ? 'Stockfish won' : 'Draw'}</span>
              <span class="muted">
                {describeResult(result, you)} · {result.result.replace('1/2-1/2', '½–½')}
              </span>
              <div class="play-actions">
                {!variant && (
                  <button class="btn btn-primary" onClick={review}>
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
                <button class={`btn ${variant && !canReplay ? 'btn-primary' : ''}`} onClick={onNewGame}>
                  New game
                </button>
              </div>
              {variant && !canReplay && <span class="muted">Game review only covers normal chess.</span>}
            </>
          ) : (
            <>
              <span class="play-result">{thinking ? 'Stockfish is thinking…' : turn === you ? 'Your move' : 'Waiting…'}</span>
              <span class="muted">
                {variant && `${variant.name} · `}You play {you === 'w' ? 'White' : 'Black'} · Level {level.level} ({level.name})
              </span>
              {snailAt && (
                <span class="muted">
                  🐌 {crawlSoon ? 'The snails crawl after Black’s next move' : `The snails crawl in ${crawlsIn(snailAt)} moves`}
                </span>
              )}
              {error && <p class="error">{error}</p>}
            </>
          )}
        </div>

        <div class="card moves-card">
          <MoveList plies={shownPlies} moves={[]} current={canReplay ? at : plies.length} onSelect={(n) => canReplay && goTo(n)} badges={false} />
          {!plies.length && <p class="muted play-empty">{you === 'w' ? 'You move first. Good luck!' : 'Stockfish moves first…'}</p>}
        </div>

        <div class="play-buttons">
          {!variant?.noTakeBack && (
            <button class="btn" onClick={takeBack} disabled={!canTakeBack} title="Undo your last move and Stockfish's reply">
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
