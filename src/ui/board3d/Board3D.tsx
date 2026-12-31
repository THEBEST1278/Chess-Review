/** The 3D board. Same props and same behavior as the flat one (Board.tsx). */
import type { Key } from '@lichess-org/chessground/types';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Badge } from '../Badge';
import { kingSquare, piecesOf, premoveDests, PROMOTIONS, queensItself, type BoardProps } from '../Board';
import { ANIMATION_MS, boardColors, useBoardPrefs } from '../boardPrefs';
import { PromotionPicker } from '../PromotionPicker';
import { CLASS_COLORS } from '../theme';
import { ATOMIC_COLORS } from './atomic';
import { glassOf } from './glass';
import { BoardScene, type Mark, type Piece3D } from './scene';

const METEOR_FALL_MS = 700;

export function Board3D({ onFail, ...props }: BoardProps & { onFail: () => void }) {
  const { fen, orientation, lastMove, classification, arrows, inCheck, mate, plyKey, movable, promotions = PROMOTIONS, fog, booms, meteor, snails, hint, overlay } = props;
  const prefs = useBoardPrefs();
  const el = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLDivElement>(null);
  const scene = useRef<BoardScene | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [premove, setPremove] = useState<[string, string] | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string; color: 'white' | 'black'; fen: string } | null>(null);
  const [away, setAway] = useState(false);

  const turn = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const yourTurn = !!movable?.color && movable.color === turn;
  const premoves = !!movable?.premove && !!movable.color && prefs.premoves;
  const pieces = piecesOf(fen);
  // The picker belongs to the position it was opened in.
  const pending = promotion?.fen === fen ? promotion : null;
  const selected = picked && !pending && pieces.get(picked as Key)?.color === movable?.color ? picked : null;
  const destsOf = (from: string): string[] => (yourTurn ? (movable!.dests.get(from) ?? []) : premoves ? premoveDests(pieces, turn, from as Key) : []);

  const go = (from: string, to: string) => {
    setPicked(null);
    if (!yourTurn) return setPremove([from, to]);
    const promotes = movable!.isPromotion(from, to);
    if (promotes && queensItself(movable!, prefs, promotions)) movable!.onMove(from + to + 'q');
    else if (promotes) setPromotion({ from, to, color: movable!.color!, fen });
    else movable!.onMove(from + to);
  };
  // The scene lives on between renders, so it always asks the latest of these.
  const handlers = {
    press: (square: string | null, behind: string | null): boolean => {
      if (!movable?.color || pending) return false;
      if (selected) {
        const target = [square, behind].find((s) => s && s !== selected && destsOf(selected).includes(s));
        if (target) {
          go(selected, target);
          return false;
        }
      }
      setPremove(null);
      const yours = !!square && pieces.get(square as Key)?.color === movable.color && (yourTurn || premoves);
      setPicked(yours ? square : null);
      return yours;
    },
    drop: (from: string, to: string | null) => {
      if (to === from) return;
      if (to && destsOf(from).includes(to)) go(from, to);
      else setPicked(null);
    },
    drawn: () => {
      if (!badge.current || !lastMove?.[1] || !scene.current) return;
      const { x, y } = scene.current.locate(lastMove[1], scene.current.heightAt(lastMove[1]));
      badge.current.style.left = `calc(${x * 100}% + var(--badge) * 0.1)`;
      badge.current.style.top = `calc(${y * 100}% - var(--badge) * 0.5)`;
    },
  };
  const latest = useRef(handlers);
  latest.current = handlers;

  useEffect(() => {
    try {
      scene.current = new BoardScene(el.current!, {
        press: (s, b) => latest.current.press(s, b),
        drop: (a, b) => latest.current.drop(a, b),
        drawn: () => latest.current.drawn(),
        looked: setAway,
      }, prefs.skin3d);
    } catch {
      onFail(); // no WebGL here
    }
    return () => {
      scene.current?.destroy();
      scene.current = null;
      setAway(false);
    };
  }, [prefs.skin3d]);

  useEffect(() => setPremove(null), [movable?.premoveReset, premoves]);
  // Your turn again: play the queued move if it is still legal.
  useEffect(() => {
    if (!premove || !yourTurn) return;
    setPremove(null);
    const [from, to] = premove;
    // Premoved promotions become queens: there is no time to ask.
    if (movable!.dests.get(from)?.includes(to)) movable!.onMove(from + to + (movable!.isPromotion(from, to) ? 'q' : ''));
  });

  const { light, dark } = prefs.skin3d === 'atomic' ? ATOMIC_COLORS : (glassOf(prefs.skin3d) ?? boardColors(prefs));
  const dests = selected && prefs.legalMoves ? destsOf(selected) : [];
  const shownArrows = prefs.arrows ? arrows : [];
  const inFog = [...(fog ?? [])].join();

  // Every render: the scene itself works out what changed, and redrawing is cheap.
  const sceneKey = [
    prefs.skin3d, fen, orientation, lastMove?.join(), classification, inCheck, mate, plyKey, selected, premove?.join(), hint?.join(), pending?.to, dests.join(), inFog, light, dark, prefs.coordinates, prefs.highlightLastMove, prefs.animation,
    shownArrows.map((a) => a.from + a.to + a.classification).join(), snails?.map((s) => s.color + s.square + s.next).join(),
  ].join('|');
  useEffect(() => {
    const shown = new Map<string, Piece3D>(pieces as Map<string, Piece3D>);
    // While the picker is open the pawn waits on its last square.
    if (pending) {
      shown.set(pending.to, shown.get(pending.from)!);
      shown.delete(pending.from);
    }
    for (const s of snails ?? []) shown.set(s.square, { role: 'snail', color: s.color === 'w' ? 'white' : 'black' });
    const marks: Mark[] = [];
    const tint = classification ? CLASS_COLORS[classification] : '#ffd23f';
    if (prefs.highlightLastMove) for (const square of lastMove ?? []) marks.push({ square, color: tint, opacity: classification ? (prefs.skin3d === 'classic' ? 0.55 : prefs.skin3d === 'atomic' ? 0.85 : 0.7) : 0.5 });
    if (inCheck) for (const [square, p] of pieces) if (p.role === 'king' && p.color === turn) marks.push({ square, color: '#e51e1e', opacity: 0.75 });
    if (selected) marks.push({ square: selected, color: '#e2a52e', opacity: 0.7 });
    for (const square of hint ?? []) marks.push({ square, color: '#f0b429', opacity: 0.8 });
    for (const square of premove ?? []) marks.push({ square, color: '#466edc', opacity: 0.65 });
    scene.current?.update({
      pieces: shown,
      orientation,
      marks,
      dests,
      destColor: yourTurn ? '#10141a' : '#2f55c8',
      arrows: shownArrows.map((a) => ({ from: a.from, to: a.to, color: CLASS_COLORS[a.classification] })),
      rings: (snails ?? []).flatMap((s) => (s.next && s.next !== s.square ? [s.next] : [])),
      fog: fog ?? [],
      mated: mate ? kingSquare(pieces, turn) : null,
      light,
      dark,
      coordinates: prefs.coordinates,
      duration: prefs.animation === 'off' ? 0 : ANIMATION_MS[prefs.animation] * 1.5,
    });
  }, [sceneKey]);

  useEffect(() => {
    for (const b of booms ?? []) scene.current?.explode(b.square, b.big);
  }, [plyKey, booms?.map((b) => b.square).join()]);
  useEffect(() => {
    if (meteor) scene.current?.meteor(meteor, METEOR_FALL_MS);
  }, [plyKey, meteor]);

  return (
    <div class={`board board-3d skin-${prefs.skin3d}`}>
      <div ref={el} class="board-cg" />
      {classification && lastMove?.[1] && prefs.badges && (
        <div ref={badge} key={plyKey} class="board-badge">
          <Badge c={classification} size="var(--badge)" title={false} />
        </div>
      )}
      {away && (
        <button type="button" class="btn btn-sm board-reset" onClick={() => scene.current?.resetView()}>
          Reset view
        </button>
      )}
      {pending && (
        <PromotionPicker
          color={pending.color}
          letters={promotions}
          onPick={(letter) => {
            setPromotion(null);
            if (letter) movable?.onMove(pending.from + pending.to + letter);
          }}
        />
      )}
      {overlay}
    </div>
  );
}
