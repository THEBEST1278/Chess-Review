import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { HeadlessState } from '@lichess-org/chessground/state';
import type { DrawBrush, DrawShape } from '@lichess-org/chessground/draw';
import { premove } from '@lichess-org/chessground/premove';
import type { Key, Piece } from '@lichess-org/chessground/types';
import { h, type ComponentChildren, type ComponentType } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { soundFor, type Heard } from '../lib/boardSound';
import type { Classification } from '../lib/types';
import { Badge } from './Badge';
import { ANIMATION_MS, useBoardPrefs } from './boardPrefs';
import { LANDS, TOPPLE_MS } from './board3d/topple';
import { ConfirmMove } from './ConfirmMove';
import { play } from './sounds';
import { PromotionPicker } from './PromotionPicker';
import { CLASS_COLORS, withAlpha } from './theme';

export interface Arrow {
  from: string;
  to: string;
  classification: Classification;
}

export interface Movable {
  /** Which side may move now; undefined disables moving. */
  color: 'white' | 'black' | undefined;
  /** Legal destinations per origin square. */
  dests: Map<string, string[]>;
  /** Tells whether from -> to is a promotion (so the board asks which piece). */
  isPromotion: (from: string, to: string) => boolean;
  onMove: (uci: string) => void;
  /** Allow queuing a move for `color` while the other side is to move (played the moment it's legal). */
  premove?: boolean;
  /** Change this number to drop any queued premove (take-backs, new games). */
  premoveReset?: number;
  /** A real game, where the settings to confirm moves and to always make a queen apply. */
  game?: boolean;
}

export interface BoardProps {
  fen: string;
  orientation: 'white' | 'black';
  /** Highlighted squares: from and to (fewer if one is in the fog). */
  lastMove?: string[];
  /** Tints the last-move squares and colors the badge. */
  classification?: Classification;
  arrows: Arrow[];
  /** The side to move is in check. */
  inCheck?: boolean;
  /** The side to move is checkmated: its king falls over. */
  mate?: boolean;
  /** Changes on every navigation so the badge animation replays. */
  plyKey: number | string;
  movable?: Movable;
  /** What a pawn can become, as letters; in the FEN too, 'f' is a frog and 'w' a wildebeest. */
  promotions?: string[];
  /** Squares covered in fog. */
  fog?: string[];
  /** Explosions to show; big ones cover the squares around them too. */
  booms?: { square: string; big: boolean }[];
  /** Square a meteor is about to hit. */
  meteor?: string;
  /** Snails on the board, and where each crawls next if that is about to happen. */
  snails?: { color: 'w' | 'b'; square: string; next?: string }[];
  /** Squares to point out: the piece to look at, and where it could go. */
  hint?: string[];
  /** Shown on top of the board. */
  overlay?: ComponentChildren;
}

const ALL_SQUARES = [...'abcdefgh'].flatMap((f) => [...'12345678'].map((r) => (f + r) as Key));

export const ROLES: Record<string, string> = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn', f: 'frog', w: 'wildebeest', l: 'snail' };
export const PROMOTIONS = ['q', 'n', 'r', 'b'];

/** Chessground only reads normal pieces from a FEN; this knows the variant ones too. */
export function piecesOf(fen: string): Map<Key, Piece> {
  const pieces = new Map<Key, Piece>();
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let file = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) file += Number(ch);
      else pieces.set(('abcdefgh'[file++] + (8 - i)) as Key, { role: ROLES[ch.toLowerCase()] as Piece['role'], color: ch === ch.toLowerCase() ? 'black' : 'white' });
    }
  });
  return pieces;
}

export const kingSquare = (pieces: Map<Key, Piece>, color: 'white' | 'black'): string | null => [...pieces].find(([, p]) => p.role === 'king' && p.color === color)?.[0] ?? null;

/** The other way around: the first field of a FEN. */
export function boardOf(pieces: Map<Key, Piece>): string {
  const letters = Object.fromEntries(Object.entries(ROLES).map(([l, role]) => [role, l]));
  return [...'87654321']
    .map((rank) =>
      [...'abcdefgh']
        .map((file) => {
          const piece = pieces.get((file + rank) as Key);
          if (!piece) return '1';
          return piece.color === 'white' ? letters[piece.role].toUpperCase() : letters[piece.role];
        })
        .join('')
        .replace(/1+/g, (gap) => String(gap.length)),
    )
    .join('/');
}

/** The board with a move made but not yet played: whose turn it is and everything else stays. */
export function previewFen(fen: string, uci: string): string {
  const pieces = piecesOf(fen);
  const [from, to] = [uci.slice(0, 2), uci.slice(2, 4)] as Key[];
  const piece = pieces.get(from);
  if (!piece) return fen;
  const role: string = piece.role;
  if (role === 'pawn' && from[0] !== to[0] && !pieces.has(to)) pieces.delete((to[0] + from[1]) as Key); // en passant
  if (role === 'king' && Math.abs(from.charCodeAt(0) - to.charCodeAt(0)) === 2) {
    const [corner, beside] = (to[0] === 'g' ? ['h', 'f'] : ['a', 'd']).map((f) => (f + from[1]) as Key);
    const rook = pieces.get(corner);
    if (rook) pieces.delete(corner), pieces.set(beside, rook);
  }
  pieces.delete(from);
  pieces.set(to, uci[4] ? { ...piece, role: ROLES[uci[4]] as Piece['role'] } : piece);
  return fen.replace(/^\S+/, boardOf(pieces));
}

/** Make a queen without asking? */
export const queensItself = (movable: Movable, prefs: { autoQueen: boolean }, promotions: string[]): boolean => !!movable.game && prefs.autoQueen && promotions.includes('q');

const VARIANT_PIECES = /^\S*[fw]/i;

/** Make the board show these pieces, moving only what changed. */
export function showPieces(cg: Api, target: Map<Key, Piece>): void {
  const diff = new Map<Key, Piece | undefined>();
  for (const key of cg.state.pieces.keys()) if (!target.has(key)) diff.set(key, undefined);
  for (const [key, piece] of target) {
    const now = cg.state.pieces.get(key);
    if (now?.role !== piece.role || now.color !== piece.color) diff.set(key, piece);
  }
  if (diff.size) cg.setPieces(diff);
}

/** A knight's jump, or one square longer. */
function wildebeestReaches(from: string, to: string): boolean {
  const [short, long] = [from.charCodeAt(0) - to.charCodeAt(0), Number(from[1]) - Number(to[1])].map(Math.abs).sort((a, b) => a - b);
  return short === 1 && (long === 2 || long === 3);
}

/** Squares a piece could be premoved to. Chessground works them out for normal pieces only. */
export function premoveDests(pieces: Map<Key, Piece>, turnColor: 'white' | 'black', key: Key): Key[] {
  const role: string | undefined = pieces.get(key)?.role;
  if (role === 'frog') return ALL_SQUARES.filter((s) => s !== key);
  if (role === 'wildebeest') return ALL_SQUARES.filter((s) => wildebeestReaches(key, s));
  return premove({ pieces, turnColor, premovable: { additionalPremoveRequirements: () => true } } as unknown as HeadlessState, key);
}

const brushes: Record<string, DrawBrush> = {
  green: { key: 'g', color: '#15781B', opacity: 1, lineWidth: 10 },
  red: { key: 'r', color: '#882020', opacity: 1, lineWidth: 10 },
  blue: { key: 'b', color: '#003088', opacity: 1, lineWidth: 10 },
  yellow: { key: 'y', color: '#e68f00', opacity: 1, lineWidth: 10 },
};
for (const [c, color] of Object.entries(CLASS_COLORS)) brushes[c] = { key: `c-${c}`, color, opacity: 0.9, lineWidth: 11 };

interface PendingPromotion {
  from: string;
  to: string;
  color: 'white' | 'black';
  /** Position and orientation the picker was opened in. */
  fen: string;
  orientation: 'white' | 'black';
}

function squarePosition(square: string, orientation: 'white' | 'black') {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  return { col, row };
}

function FlatBoard({ fen, orientation, lastMove, classification, arrows, inCheck = false, mate = false, plyKey, movable, promotions = PROMOTIONS, fog, booms, meteor, snails, hint, overlay }: BoardProps) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const movableRef = useRef(movable);
  movableRef.current = movable;
  const shownRef = useRef({ fen, orientation });
  shownRef.current = { fen, orientation };
  const [promotion, setPromotion] = useState<PendingPromotion | null>(null);
  const turn = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const prefs = useBoardPrefs();
  const queens = useRef(false);
  queens.current = !!movable && queensItself(movable, prefs, promotions);
  const shownArrows = prefs.arrows ? arrows : [];
  const premoveOn = !!movable?.premove && !!movable.color && prefs.premoves;

  // The picker belongs to the position it was opened in. If the game moves on
  // underneath it (take back, stepping through moves, flipping the board), it
  // is gone and the board must show the new position.
  const pending = promotion && promotion.fen === fen && promotion.orientation === orientation ? promotion : null;
  useEffect(() => {
    if (promotion && !pending) setPromotion(null);
  });

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      fen: VARIANT_PIECES.test(fen) ? '8/8/8/8/8/8/8/8' : fen,
      orientation,
      coordinates: prefs.coordinates,
      disableContextMenu: true,
      animation: { enabled: true, duration: 180 },
      highlight: { lastMove: true, check: true },
      movable: {
        free: false,
        showDests: true,
        events: {
          after: (orig, dest, meta) => {
            const m = movableRef.current;
            if (!m) return;
            // Premoved promotions auto-queen, as on chess.com: there is no time to ask.
            if ((meta?.premove || queens.current) && m.isPromotion(orig, dest)) return m.onMove(orig + dest + 'q');
            if (m.isPromotion(orig, dest)) setPromotion({ from: orig, to: dest, color: m.color ?? 'white', ...shownRef.current });
            else m.onMove(orig + dest);
          },
        },
      },
      premovable: { enabled: false, showDests: true, castle: true },
      draggable: { enabled: true, showGhost: true },
      drawable: { enabled: false, visible: true, brushes: brushes as never },
    });
    return () => api.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.coordinates]);

  useEffect(() => {
    api.current?.cancelPremove();
  }, [movable?.premoveReset]); // chessground only reads coordinates at creation, so rebuild on change

  const destsKey = movable ? `${movable.color}|${[...movable.dests].map(([k, v]) => k + v.join('')).join()}` : '';

  // Sync the board with the position. While a promotion is being chosen the
  // pawn stays where it was dropped; once the picker closes (piece chosen,
  // cancelled, or abandoned because the position changed) this runs again.
  useEffect(() => {
    const cg = api.current;
    if (!cg) return;
    if (pending) {
      cg.setAutoShapes(shownArrows.map((a): DrawShape => ({ orig: a.from as Key, dest: a.to as Key, brush: a.classification })));
      return;
    }
    const mixed = VARIANT_PIECES.test(fen);
    if (mixed) showPieces(cg, piecesOf(fen));
    cg.set({
      ...(!mixed && { fen }),
      orientation,
      turnColor: turn,
      check: inCheck,
      lastMove: lastMove as Key[] | undefined,
      movable: { color: movable?.color, dests: (movable?.dests ?? new Map()) as Map<Key, Key[]>, showDests: prefs.legalMoves },
      premovable: { enabled: premoveOn, showDests: prefs.legalMoves },
      animation: { enabled: prefs.animation !== 'off', duration: ANIMATION_MS[prefs.animation] },
      highlight: { lastMove: prefs.highlightLastMove, check: true, custom: new Map([...(fog ?? []).map((s): [Key, string] => [s as Key, 'fog']), ...(hint ?? []).map((s): [Key, string] => [s as Key, 'hint'])]) },
    });
    // Chessground works out premoves itself, but would give a frog or wildebeest a knight's.
    // Only while waiting: it would draw these on our own turn too.
    cg.state.premovable.customDests = undefined;
    if (mixed && turn !== movable?.color) {
      const dests = new Map<Key, Key[]>();
      dests.get = (key) => premoveDests(cg.state.pieces, cg.state.turnColor, key);
      cg.state.premovable.customDests = dests;
    }
    cg.setAutoShapes(shownArrows.map((a): DrawShape => ({ orig: a.from as Key, dest: a.to as Key, brush: a.classification })));
    // Our turn again: fire the queued premove (chessground drops it if it is no longer legal).
    if (!premoveOn) cg.cancelPremove();
    else if (turn === movable?.color) cg.playPremove();
  }, [fen, orientation, inCheck, lastMove?.[0], lastMove?.[1], shownArrows.map((a) => a.from + a.to + a.classification).join(), destsKey, !!pending, prefs, premoveOn, fog?.join(), hint?.join()]);

  const choosePromotion = (piece: string | null) => {
    const p = pending;
    setPromotion(null); // closing the picker re-syncs the board (puts the pawn back if cancelled)
    if (p && piece) movableRef.current?.onMove(p.from + p.to + piece);
  };

  const badgeSquare = lastMove?.[1];
  const pos = badgeSquare ? squarePosition(badgeSquare, orientation) : null;
  const fall = meteor ? squarePosition(meteor, orientation) : null;
  // A board that opens on a mate shows the king already down.
  const opened = useRef<string | null>(fen);
  if (opened.current !== fen) opened.current = null;
  const mated = mate ? kingSquare(piecesOf(fen), turn) : null;
  const down = mated ? squarePosition(mated, orientation) : null;
  const tint = classification ? withAlpha(CLASS_COLORS[classification], 0.42) : 'rgba(255, 214, 102, 0.35)';

  return (
    <div class={`board ${movable?.color ? 'board-movable' : ''} ${mated ? `board-mated-${turn}` : ''}`} style={{ '--lastmove': tint } as Record<string, string>}>
      <div ref={el} class="board-cg" />
      {down && (
        <div class="board-mate" aria-hidden="true" key={`mate-${fen}`}>
          <div
            class={`board-mate-king cg-wrap ${opened.current || prefs.animation === 'off' ? 'board-mate-still' : ''}`}
            style={{ left: `${down.col * 12.5}%`, top: `${down.row * 12.5}%`, '--wait': `${ANIMATION_MS[prefs.animation]}ms` } as Record<string, string>}
          >
            {h('piece', { class: `king ${turn}` })}
          </div>
        </div>
      )}
      {pos && classification && prefs.badges && (
        <div
          key={plyKey}
          class="board-badge"
          style={{ left: `calc(${(pos.col + 1) * 12.5}% - var(--badge) * 0.62)`, top: `calc(${pos.row * 12.5}% - var(--badge) * 0.38)` }}
        >
          <Badge c={classification} size="var(--badge)" title={false} />
        </div>
      )}
      {snails?.map(({ color, square, next }) => {
        const place = (s: string) => {
          const { col, row } = squarePosition(s, orientation);
          return { left: `${col * 12.5}%`, top: `${row * 12.5}%` };
        };
        return [
          next && next !== square && <div key={`next-${color}`} class="board-snail-next" aria-hidden="true" style={place(next)} />,
          <img key={color} class="board-snail" src={`pieces/snail/${color}L.svg`} alt={`${color === 'w' ? 'White' : 'Black'} snail on ${square}`} draggable={false} style={place(square)} />,
        ];
      })}
      {booms?.map(({ square, big }) => {
        const { col, row } = squarePosition(square, orientation);
        return (
          <div key={`boom-${plyKey}-${square}`} class={`board-boom ${big ? 'board-boom-big' : ''}`} aria-hidden="true" style={{ left: `${col * 12.5}%`, top: `${row * 12.5}%` }}>
            💥
          </div>
        );
      })}
      {fall && (
        <div key={`meteor-${plyKey}`} class="board-meteor" aria-hidden="true" style={{ left: `${fall.col * 12.5}%`, top: `${fall.row * 12.5}%` }}>
          ☄️
        </div>
      )}
      {pending && <PromotionPicker color={pending.color} letters={promotions} onPick={choosePromotion} />}
      {overlay}
    </div>
  );
}

/** Moves, captures and checks can be heard, on either board. */
function useSounds({ fen, lastMove, inCheck = false, mate = false, booms, fog, orientation }: BoardProps) {
  const { animation } = useBoardPrefs();
  const now: Heard = { fen, lastMove, check: inCheck, mate, boom: !!booms?.length, fogFor: fog && orientation };
  const before = useRef(now);
  useEffect(() => {
    const sound = soundFor(before.current, now);
    before.current = now;
    if (!sound) return;
    const travel = ANIMATION_MS[animation];
    const stops = [play(sound, sound === 'boom' ? 0 : travel * 0.6)];
    // The king hits the board a little later.
    if (sound === 'mate' && travel) stops.push(play('thud', travel + TOPPLE_MS * LANDS));
    return () => stops.forEach((stop) => stop());
  }, [fen]);
}

/** With "Confirm moves" on, holds each move back until the ✓. */
function useConfirm(props: BoardProps): BoardProps {
  const { confirmMoves } = useBoardPrefs();
  const { movable, fen } = props;
  const [asked, setAsked] = useState<{ uci: string; fen: string } | null>(null);
  // Only for the position it was made in, while it can still be played.
  const asking = asked && asked.fen === fen && movable?.color ? asked.uci : null;
  useEffect(() => {
    if (asked && !asking) setAsked(null);
  });
  if (!movable?.game || (!confirmMoves && !asking)) return props;
  if (!asking) return { ...props, movable: { ...movable, onMove: (uci) => setAsked({ uci, fen }) } };
  const [from, to] = [asking.slice(0, 2), asking.slice(2, 4)];
  return {
    ...props,
    fen: previewFen(fen, asking),
    lastMove: [from, to],
    inCheck: false,
    hint: undefined,
    movable: { ...movable, color: undefined, dests: new Map() },
    overlay: (
      <ConfirmMove
        top={squarePosition(to, props.orientation).row > 5}
        onNo={() => setAsked(null)}
        onYes={() => {
          setAsked(null);
          movable.onMove(asking);
        }}
      />
    ),
  };
}

type Board3DType = ComponentType<BoardProps & { onFail: () => void }>;
let board3D: Board3DType | null = null;

/** The board, flat or in 3D (which is only downloaded once somebody turns it on). */
export function Board(given: BoardProps) {
  useSounds(given); // a move is heard once it is played
  const props = useConfirm(given);
  const { view3d } = useBoardPrefs();
  const [Loaded, setLoaded] = useState<Board3DType | null>(() => board3D);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!view3d || Loaded) return;
    let live = true;
    import('./board3d/Board3D').then(
      (m) => {
        board3D = m.Board3D;
        if (live) setLoaded(() => m.Board3D);
      },
      () => live && setFailed(true),
    );
    return () => void (live = false);
  }, [view3d]);
  if (view3d && Loaded && !failed) return <Loaded {...props} onFail={() => setFailed(true)} />;
  if (!view3d || !failed) return <FlatBoard {...props} />;
  return (
    <div class="board-fallback">
      <FlatBoard {...props} />
      <p class="board-note">This browser can’t show the 3D board, so here’s the flat one.</p>
    </div>
  );
}
