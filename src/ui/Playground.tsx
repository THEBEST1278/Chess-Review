/** The playground: put any pieces on the board, pick any mix of rules, then play it. */
import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import { dragNewPiece } from '@lichess-org/chessground/drag';
import type { Key, Piece } from '@lichess-org/chessground/types';
import { h } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { customRules, isSetup, KINGS_ONLY, mirrored, NEW_SETUP, placePiece, setupProblem, START_BOARD, type CustomRules, type CustomSetup } from '../lib/custom';
import { load, save } from '../lib/storage';
import type { Color } from '../lib/types';
import { boardOf, piecesOf, ROLES, showPieces } from './Board';
import { useBoardPrefs } from './boardPrefs';
import { FriendSetup } from './FriendSetup';
import type { PlayHubProps } from './PlayHub';
import { PlaySetup } from './PlaySetup';

const PALETTE = ['k', 'q', 'r', 'b', 'n', 'p', 'f', 'w', 'l'];
const RULES: [keyof CustomRules, string, string][] = [
  ['atomic', 'Atomic', 'atomic'],
  ['meteors', 'Meteors', 'meteor'],
  ['roulette', 'Russian Roulette', 'roulette'],
];
/** What a tap on the board does: put down this piece (a FEN letter), erase, or pick up and move. */
type Tool = string | 'erase' | null;

const letterFor = (letter: string, color: Color) => (color === 'w' ? letter.toUpperCase() : letter);
const colorName = (letter: string) => (letter === letter.toUpperCase() ? 'white' : 'black');

function EditorBoard({ board, tool, onChange, onDropped, onApi }: { board: string; tool: Tool; onChange: (board: string) => void; onDropped: () => void; onApi: (cg: Api) => void }) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const now = useRef({ board, onChange, onDropped });
  now.current = { board, onChange, onDropped };
  const prefs = useBoardPrefs();
  /** Show a board right away and report it, so chessground and the setup never disagree. */
  const apply = (cg: Api, b: string) => {
    showPieces(cg, piecesOf(b));
    now.current.onChange(b);
  };

  useEffect(() => {
    const read = () => boardOf(cg.state.pieces);
    const cg = Chessground(el.current!, {
      fen: '8/8/8/8/8/8/8/8',
      autoCastle: false,
      coordinates: prefs.coordinates,
      animation: { enabled: false },
      highlight: { lastMove: false, check: false },
      drawable: { enabled: false },
      draggable: { enabled: true, showGhost: true, deleteOnDropOff: true },
      movable: {
        free: true,
        color: 'both',
        events: {
          after: () => now.current.onChange(read()),
          afterNewPiece: (_role, key) => {
            const piece = cg.state.pieces.get(key)!;
            const letter = Object.keys(ROLES).find((l) => ROLES[l] === piece.role)!;
            apply(cg, placePiece(read(), key, letterFor(letter, piece.color === 'white' ? 'w' : 'b')));
            now.current.onDropped();
          },
        },
      },
      events: {
        // Also called when a piece is dragged off the board.
        change: () => setTimeout(() => !cg.state.draggable.current && now.current.onChange(read())),
      },
    });
    api.current = cg;
    onApi(cg);
    showPieces(cg, piecesOf(now.current.board));
    return () => cg.destroy();
  }, [prefs.coordinates]);

  useEffect(() => {
    const cg = api.current;
    if (!cg) return;
    showPieces(cg, piecesOf(board));
  }, [board]);

  // (On its own: showing the board again would drop the new piece being dragged.)
  useEffect(() => {
    const cg = api.current;
    if (!cg) return;
    cg.set({ selectable: { enabled: tool === null } });
    cg.selectSquare(null);
  }, [tool]);

  // A tap (not a drag) with a tool in hand.
  const press = useRef<{ key?: Key; x: number; y: number } | null>(null);
  const down = (e: PointerEvent) => {
    press.current = { key: api.current?.getKeyAtDomPos([e.clientX, e.clientY]), x: e.clientX, y: e.clientY };
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    press.current = null;
    if (!p?.key || !tool || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return;
    const { key } = p;
    // After chessground is done with the same tap.
    setTimeout(() => {
      const cg = api.current;
      if (!cg) return;
      const there = cg.state.pieces.get(key);
      const same = there && tool !== 'erase' && (there.role as string) === ROLES[tool.toLowerCase()] && there.color === colorName(tool);
      apply(cg, placePiece(boardOf(cg.state.pieces), key, tool === 'erase' || same ? null : tool));
    });
  };

  return (
    <div class="board" onPointerDownCapture={down} onPointerUpCapture={up}>
      <div ref={el} class="board-cg" />
    </div>
  );
}

export function Playground(props: PlayHubProps) {
  const [setup, setSetup] = useState<CustomSetup>(() => {
    const saved = load<CustomSetup>('customSetup', NEW_SETUP);
    return isSetup(saved) ? saved : NEW_SETUP;
  });
  const [tool, setTool] = useState<Tool>(null);
  const [against, setAgainst] = useState<'stockfish' | 'friend'>(() => (load<string>('customAgainst', 'stockfish') === 'friend' ? 'friend' : 'stockfish'));
  const cg = useRef<Api | null>(null);
  const { board, rules } = setup;
  const change = (part: Partial<CustomSetup>) =>
    setSetup((s) => {
      const next = { ...s, ...part };
      save('customSetup', next);
      return next;
    });
  const setBoard = (b: string) => change({ board: b });
  const problem = setupProblem(setup);
  const normal = !rules.atomic && !rules.meteors && !rules.roulette;

  /** Press a palette piece: drag it onto the board, or let go and tap squares to put it there. */
  const pick = (e: MouseEvent | TouchEvent, letter: string) => {
    if ('button' in e && e.button !== 0) return;
    if (e.cancelable) e.preventDefault(); // no scrolling, and no mouse events after a touch
    setTool(letter);
    if (cg.current) dragNewPiece(cg.current.state, { role: ROLES[letter.toLowerCase()] as Piece['role'], color: colorName(letter) }, e as never, true);
  };

  const palette = (color: Color) => (
    <div class="palette cg-wrap" role="group" aria-label={`${color === 'w' ? 'White' : 'Black'} pieces`}>
      {PALETTE.map((l) => {
        const letter = letterFor(l, color);
        const name = `${colorName(letter)} ${ROLES[l]}`;
        return (
          <button
            key={letter}
            type="button"
            class={`palette-piece ${tool === letter ? 'on' : ''}`}
            aria-label={name}
            aria-pressed={tool === letter}
            title={name}
            onMouseDown={(e) => pick(e, letter)}
            onTouchStart={(e) => pick(e, letter)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setTool(letter)}
          >
            {h('piece', { class: `${ROLES[l]} ${colorName(letter)}` })}
          </button>
        );
      })}
    </div>
  );

  const saved = props.savedVariantGame?.custom ? props.savedVariantGame : null;
  return (
    <div class="playground">
      <p class="muted setup-blurb">
        {tool === null ? 'Drag pieces onto the board. Drag them off to remove them.' : tool === 'erase' ? 'Tap a piece to remove it.' : `Tap squares to add a ${ROLES[tool.toLowerCase()]}, or tap Move when you’re done.`}
      </p>
      <div class="playground-board">
        {palette('b')}
        <EditorBoard board={board} tool={tool} onChange={setBoard} onDropped={() => setTool(null)} onApi={(api) => (cg.current = api)} />
        {palette('w')}
        <div class="playground-tools">
          <button type="button" class={`btn btn-sm ${tool === null ? 'on' : ''}`} aria-pressed={tool === null} onClick={() => setTool(null)}>
            Move
          </button>
          <button type="button" class={`btn btn-sm ${tool === 'erase' ? 'on' : ''}`} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}>
            Erase
          </button>
          <button type="button" class="btn btn-sm" onClick={() => setBoard(START_BOARD)}>
            Start position
          </button>
          <button type="button" class="btn btn-sm" onClick={() => setBoard(KINGS_ONLY)}>
            Clear
          </button>
          <button type="button" class="btn btn-sm" title="Give Black the same army as White" onClick={() => setBoard(mirrored(board))}>
            Copy White to Black
          </button>
        </div>
      </div>

      <div class="setup-row">
        <span class="setup-label">Rules (mix as many as you like)</span>
        <div class="rule-chips" role="group" aria-label="Rules">
          <button type="button" class={`rule-chip ${normal ? 'on' : ''}`} aria-pressed={normal} onClick={() => change({ rules: NEW_SETUP.rules })}>
            Normal
          </button>
          {RULES.map(([key, label, icon]) => (
            <button key={key} type="button" class={`rule-chip ${rules[key] ? 'on' : ''}`} aria-pressed={rules[key]} onClick={() => change({ rules: { ...rules, [key]: !rules[key] } })}>
              <img src={`pieces/${icon}/icon.svg`} alt="" width="22" height="22" />
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul class="variant-rules">
        {customRules(setup).map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>

      <p class="setup-problem" role="status">
        {problem}
      </p>
      <div class="seg seg-lg play-modes" role="radiogroup" aria-label="Opponent">
        {(
          [
            ['stockfish', 'vs Stockfish'],
            ['friend', 'vs a friend'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={against === value}
            class={against === value ? 'on' : ''}
            onClick={() => {
              setAgainst(value);
              save('customAgainst', value);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {against === 'stockfish' ? (
        <PlaySetup saved={saved} disabled={!!problem} onStart={(color, level) => props.onPlayCustom(setup, color, level)} onResume={props.onResumeVariant} />
      ) : (
        <FriendSetup
          saved={props.savedCustomFriendGame}
          disabled={!!problem}
          onStart={(white, black, autoFlip) => props.onPlayFriend(white, black, autoFlip, setup)}
          onResume={props.onResumeCustomFriend}
        />
      )}
    </div>
  );
}
