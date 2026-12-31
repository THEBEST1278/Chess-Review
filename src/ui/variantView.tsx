/** What games against Stockfish and games between friends share when they are played by variant rules. */
import { Chess } from 'chess.js';
import { useEffect, useState } from 'preact/hooks';
import { ROULETTE, type Variant } from '../config/variants';
import { isPromotion, legalDests, legalUcis, replay } from '../lib/explore';
import type { Ply } from '../lib/pgn';
import { detectResult, type PlayResult } from '../lib/play';
import type { Color } from '../lib/types';
import { crawlsIn, disguise, moveUci, parseFen, pullTrigger, replayVariant, snails, squareName, toFen, watchSky, type Position, type VariantGame } from '../lib/variantRules';

export const START = new Chess().fen();

export function pliesOf(chess: Chess): Ply[] {
  return chess.history({ verbose: true }).map((m, i) => ({
    index: i,
    moveNumber: Number(m.before.split(' ')[5]),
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

export interface GameView {
  fen: string;
  turn: Color;
  plies: Ply[];
  result: PlayResult | null;
  ucis: string[];
  dests: Map<string, string[]>;
  isPromotion: (from: string, to: string) => boolean;
  variantGame?: VariantGame;
}

/** What the board draws: secret queens as pawns, and no snails (they are drawn on top). */
const drawable = (fen: string) => disguise(fen).replace(/^\S+/, (rows) => rows.replace(/l/gi, '1'));
export const boardFen = (p: Position) => drawable(toFen(p));
/** For when the game is over: secret queens drawn as queens. */
export const revealed = (fen: string) => drawable(fen.replace(/^\S+/, (rows) => rows.replace(/s/g, 'q').replace(/S/g, 'Q')));

export function viewGame(moves: string[], variant: Variant | undefined, startFen = variant?.startFen): GameView {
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

/** Let chance have its say on a move: does the moved piece explode, does a meteor fall? */
export function withLuck(uci: string, variant: Variant | undefined, game: VariantGame | undefined): string {
  if (!variant || !game) return uci;
  const shot = variant.roulette ? pullTrigger(game, uci, Math.random) : uci;
  return variant.meteors ? watchSky(game, shot, Math.random) : shot;
}

export const PIECE_NAMES: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', f: 'frog', w: 'wildebeest' };

/** "a pawn, a queen and 2 rooks" */
function listPieces(types: string[]): string {
  const parts = [...new Set(types)].map((t) => {
    const n = types.filter((x) => x === t).length;
    return n === 1 ? `a ${PIECE_NAMES[t]}` : `${n} ${PIECE_NAMES[t]}s`;
  });
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : (parts[0] ?? '');
}

/** How long an exploding piece stands on its new square first. */
const FUSE_MS = 350;
/** How long a meteor takes to fall (as in board.css). */
const METEOR_FALL_MS = 700;
/** How long an explosion gets before the next move. */
const BANG_MS = 800;

/** A piece lands first, then things blow up (not replayed when a saved game opens). */
export function useLanding(game: VariantGame | undefined, moves: string[]) {
  const [settled, setSettled] = useState(moves.length);
  const bang = game?.bangs[moves.length - 1];
  const fuse = bang?.meteor ? METEOR_FALL_MS : FUSE_MS;
  const landed = settled === moves.length ? null : (game?.landed ?? null);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(moves.length), fuse);
    return () => clearTimeout(timer);
  }, [moves]);
  return {
    /** The board just before the bang, while waiting for it. */
    landed,
    /** Where a meteor is falling right now. */
    meteor: landed ? bang?.meteor : undefined,
    /** Time the last move needs before anybody should reply. */
    show: game?.landed ? fuse + BANG_MS : 0,
  };
}

/** Explosions to show for the ply on the board. */
export function booms(game: VariantGame | undefined, ply: Ply | undefined, variant: Variant | undefined) {
  const bang = ply && game?.bangs[ply.index];
  if (!bang) return undefined;
  const list = [];
  if (bang.boom) list.push({ square: bang.boom, big: !!variant?.atomic && !!ply.captured });
  if (bang.meteor) list.push({ square: bang.meteor, big: false });
  return list;
}

/** The snails in a position, and when they next move. */
export function snailState(variant: Variant | undefined, fen: string, over: boolean) {
  if (!variant?.snails) return null;
  const p = parseFen(fen, variant);
  const soon = !over && crawlsIn(p) === 1;
  const all = snails(p);
  return {
    onBoard: all.map((s) => ({ color: s.color, square: squareName(s.square), next: soon ? squareName(s.next) : undefined })),
    /** The side to move is about to lose its king to a snail. */
    hunted: soon && all.some((s) => p.board[s.next]?.type === 'k' && p.board[s.next]?.color === p.turn),
    clock: soon ? 'The snails crawl after Black’s next move' : `The snails crawl in ${crawlsIn(p)} moves`,
  };
}

export interface Owner {
  /** "You", "Ana" */
  name: string;
  /** "your", "Ana’s" */
  own: string;
}

const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** What chance, blasts and snails did after the ply on the board. `bad` tells whose losses are bad news. */
export function BangNews({ game, ply, owner, bad }: { game: VariantGame | undefined; ply: Ply | undefined; owner: (c: Color) => Owner; bad: (c: Color) => boolean }) {
  if (!game || !ply) return null;
  const { boom, meteor } = game.bangs[ply.index];
  const lost = game.destroyed[ply.index].filter((d) => d.type !== 'k');
  const blasted = game.destroyed[ply.index].filter((d) => d.by === 'blast');
  const tone = (c: Color) => (bad(c) ? 'boom-text' : 'secret-text');
  const hit = lost.find((d) => d.by === 'meteor');
  const toll = (['w', 'b'] as const)
    .map((c) => [c, listPieces(blasted.filter((d) => d.color === c && d.type !== 'k').map((d) => d.type))] as const)
    .sort(([a], [b]) => Number(bad(b)) - Number(bad(a)))
    .filter(([, what]) => what)
    .map(([c, what]) => `${owner(c).name} lost ${what}.`);
  return (
    <>
      {boom && (
        <strong class="boom-text">
          💥 {blasted.length ? toll.join(' ') : `${capital(owner(ply.color).own)} ${PIECE_NAMES[ply.promotion ?? ply.piece]} exploded!`}
        </strong>
      )}
      {lost
        .filter((d) => d.by === 'snail')
        .map((d) => (
          <strong key={d.square} class={tone(d.color)}>
            🐌 A snail crushed {owner(d.color).own} {PIECE_NAMES[d.type]}!
          </strong>
        ))}
      {meteor && (
        <strong class={hit ? tone(hit.color) : 'boom-text'}>
          ☄️ {hit ? `A meteor destroyed ${owner(hit.color).own} ${PIECE_NAMES[hit.type]} on ${meteor}!` : `A meteor hit ${meteor}. Nothing was there.`}
        </strong>
      )}
    </>
  );
}

/** Russian Roulette: pieces a side has lost so far. */
export function RouletteCount({ moves, color }: { moves: string[]; color: Color }) {
  return (
    <span class="boom-count" title="Pieces lost to Russian Roulette">
      💥 {moves.filter((m, i) => m.includes('*') && (i % 2 ? 'b' : 'w') === color).length}/{ROULETTE.maxPerSide}
    </span>
  );
}

/** Step through a finished variant game (0 = the start). */
export function useReplay(active: boolean, length: number) {
  const [replayAt, setReplayAt] = useState(Infinity);
  const clamp = (n: number) => Math.max(0, Math.min(length, n));
  const goTo = (n: number) => setReplayAt(clamp(n));
  /** Relative to the latest position, so quick key presses all count. */
  const step = (by: number) => setReplayAt((r) => clamp(Math.min(r, length) + by));
  useEffect(() => {
    if (!active) return;
    const keys: Record<string, () => void> = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Home: () => goTo(0), End: () => goTo(length) };
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select');
      if (e.altKey || e.ctrlKey || e.metaKey || typing || !(e.key in keys)) return;
      e.preventDefault();
      keys[e.key]();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, length]);
  return { at: Math.min(replayAt, length), goTo, reset: () => setReplayAt(Infinity) };
}

export function ReplayControls({ at, length, goTo }: { at: number; length: number; goTo: (n: number) => void }) {
  const button = (to: number, disabled: boolean, title: string, label: string, path: string) => (
    <button class="btn icon" onClick={() => goTo(to)} disabled={disabled} title={title} aria-label={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  );
  return (
    <nav class="controls" aria-label="Replay">
      {button(0, at === 0, 'Start (Home)', 'Start of the game', 'M6 5v14M18 5l-8 7 8 7z')}
      {button(at - 1, at === 0, 'Previous (←)', 'Previous move', 'M16 5l-8 7 8 7z')}
      <span class="controls-pos">
        {at} / {length}
      </span>
      {button(at + 1, at === length, 'Next (→)', 'Next move', 'M8 5l8 7-8 7z')}
      {button(length, at === length, 'End (End)', 'End of the game', 'M18 5v14M6 5l8 7-8 7z')}
    </nav>
  );
}
