/** The opponents: along a road your pawn climbs, or as a plain grid when you may play anyone. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PERSONAS, REMATCHES, type Persona } from '../config/personas';
import { isOpen } from '../lib/ladder';
import { pointAt, ROAD, ROAD_LENGTH, stepsOf, STOPS, TILE, TILES, waitAt } from '../lib/path';
import type { Trophies } from '../lib/persona';
import { load, save } from '../lib/storage';
import { useBoardPrefs } from './boardPrefs';
import { PersonaFace } from './PersonaFace';
import { play } from './sounds';

/** How far you were when the road was last on screen: 0 to 8, and on to 16 for the rematches. */
const SEEN_KEY = 'pathSeen';
const STEP_MS = 1100;
const LONGEST_MS = 3600;
const HOP = 26;
const BREAK_MS = 1000;

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const place = (s: number) => {
  const { x, y } = pointAt(s);
  return { left: `${(x / ROAD.width) * 100}%`, top: `${(y / ROAD.height) * 100}%` };
};
/** The same for a tile each time, but all over the place. */
const scatter = (i: number, salt: number) => ((Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453) % 1) * 2;

export const Stars = ({ n }: { n: number }) => (
  <span class="persona-stars" aria-hidden="true">
    {'★'.repeat(n)}
    <i>{'★'.repeat(5 - n)}</i>
  </span>
);

interface Props {
  round: 'first' | 'rematch';
  trophies: Trophies;
  /** The grid instead of the road. */
  anyone?: boolean;
  /** Without this it is only to look at. */
  onPick?: (p: Persona) => void;
  selected?: Persona;
  /** Tapping the crown once you got there. */
  onFinish?: () => void;
}

export function LadderPath({ round, trophies, anyone = false, onPick, selected, onFinish }: Props) {
  const people = round === 'first' ? PERSONAS : REMATCHES;
  const base = round === 'first' ? 0 : PERSONAS.length;
  const steps = stepsOf(trophies, people);
  const pieces = useBoardPrefs().pieces;
  const [from] = useState(() => Math.max(0, Math.min(steps, load<number>(SEEN_KEY, 0) - base)) || 0);
  /** How far along the road the pawn has come. */
  const [reached, setReached] = useState(() => waitAt(from));
  const [arrived, setArrived] = useState(from === steps);
  const box = useRef<HTMLDivElement>(null);
  const road = useRef<SVGSVGElement>(null);
  const pawn = useRef<HTMLImageElement>(null);

  // Walk to where you are now, once somebody is looking.
  useEffect(() => {
    if (anyone || arrived || !box.current) return;
    const [a, b] = [waitAt(from), waitAt(steps)];
    let frame = 0;
    let started = 0;
    const done = () => {
      save(SEEN_KEY, Math.max(load<number>(SEEN_KEY, 0), base + steps));
      setReached(b);
      setArrived(true);
    };
    const tiles = road.current ? [...road.current.children] : [];
    const long = Math.min(LONGEST_MS, STEP_MS * (steps - from));
    const hops = Math.max(1, Math.round((b - a) / (HOP * Math.max(1, (steps - from) / 2))));
    const walk = (now: number) => {
      started ||= now;
      const t = Math.min(1, (now - started) / long);
      const s = a + (b - a) * t;
      const spot = place(s);
      const lift = Math.abs(Math.sin(t * hops * Math.PI));
      if (pawn.current) Object.assign(pawn.current.style, spot, { transform: `translate(-50%, ${-78 - lift * 38}%)` });
      tiles.forEach((el, i) => el.classList.toggle('walked', TILES[i].s <= s));
      if (t < 1) frame = requestAnimationFrame(walk);
      else {
        play('move');
        done();
      }
    };
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        if (calm()) done();
        else setTimeout(() => (frame = requestAnimationFrame(walk)), 350);
      },
      { threshold: 0.45 },
    );
    watch.observe(box.current);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
      frame = -1;
    };
  }, [anyone, steps]);

  // From the road to the grid and back: the road falls apart or comes together while everyone walks to their new place.
  const [breaking, setBreaking] = useState(false);
  const shown = useRef(anyone);
  const before = useRef<{ height: number; at: Map<string, DOMRect> } | null>(null);
  if (shown.current !== anyone && !before.current && box.current) {
    before.current = { height: box.current.offsetHeight, at: new Map([...box.current.querySelectorAll<HTMLElement>('[data-id]')].map((el) => [el.dataset.id!, el.getBoundingClientRect()])) };
  }
  useLayoutEffect(() => {
    if (shown.current === anyone) return;
    shown.current = anyone;
    const old = before.current;
    before.current = null;
    if (!old || !box.current || calm()) return;
    const el = box.current;
    const delay = anyone ? 380 : 0;
    const easing = 'cubic-bezier(0.3, 1.25, 0.5, 1)';
    el.animate([{ height: `${old.height}px` }, { height: `${el.offsetHeight}px` }], { duration: 560, delay, easing: 'ease-in-out', fill: 'backwards' });
    [...el.querySelectorAll<HTMLElement>('[data-id]')].forEach((stop, i) => {
      const was = old.at.get(stop.dataset.id!);
      if (!was) return;
      const now = stop.getBoundingClientRect();
      const [dx, dy] = [was.left + was.width / 2 - now.left - now.width / 2, was.top + was.height / 2 - now.top - now.height / 2];
      stop.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }], { duration: 620, delay: delay + i * 35, easing, fill: 'backwards' });
    });
    setBreaking(true);
    const timer = setTimeout(() => setBreaking(false), BREAK_MS);
    return () => clearTimeout(timer);
  }, [anyone]);

  const Stop = onPick ? 'button' : 'span';
  const top = steps === people.length && arrived;
  const hero = round === 'rematch' || top ? 'wQ' : 'wP';
  const showRoad = !anyone || breaking;
  return (
    <div
      ref={box}
      class={`ladder ${anyone ? 'personas' : 'is-path'} ${breaking ? (anyone ? 'is-breaking' : 'is-building') : ''} ${top ? 'is-top' : ''}`}
      {...(onPick ? { role: 'radiogroup', 'aria-label': 'Opponent' } : { role: 'img', 'aria-label': `${steps} of ${people.length} behind you` })}
    >
      {showRoad && (
        <div class="road" aria-hidden="true">
          <svg ref={road} viewBox={`0 0 ${ROAD.width} ${ROAD.height}`}>
            {TILES.map((t, i) => (
              <g key={i} class={`${t.dark ? 'dark' : 'light'} ${t.s <= reached ? 'walked' : ''}`} transform={`translate(${t.x} ${t.y}) rotate(${t.turn})`}>
                <rect x={-TILE / 2} y={-TILE / 2} width={TILE + 0.4} height={TILE} style={breaking ? ({ '--dx': `${scatter(i, 1) * 70}px`, '--dy': `${scatter(i, 2) * 70}px`, '--spin': `${scatter(i, 3) * 260}deg`, '--wait': `${Math.round((t.s / ROAD_LENGTH) * 320)}ms` } as Record<string, string>) : undefined} />
              </g>
            ))}
          </svg>
        </div>
      )}
      {showRoad && (
        <div class="road road-front" aria-hidden="true">
          <img ref={pawn} class={`road-pawn ${top ? 'crowned' : ''}`} src={`pieces/${pieces}/${hero}.svg`} alt="" style={{ ...place(reached), transform: 'translate(-50%, -78%)' }} />
        </div>
      )}
      {people.map((p, i) => {
        const won = trophies[p.id];
        const shut = !anyone && !isOpen(trophies, p);
        const mark = won?.wins ? (won.clean ? 'beaten without take-backs or hints' : 'beaten') : '';
        return (
          <Stop
            key={p.id}
            data-id={p.id}
            style={anyone ? undefined : place(STOPS[i])}
            class={`persona ${p === selected ? 'on' : ''} ${shut ? 'locked' : ''} ${!anyone && i === steps ? 'is-next' : ''}`}
            {...(onPick && {
              type: 'button' as const,
              role: 'radio' as const,
              'aria-checked': p === selected,
              'aria-label': `${p.name}, ${p.title}, difficulty ${p.stars} of 5${mark && `, ${mark}`}${shut ? ', locked' : ''}`,
              onClick: () => onPick(p),
            })}
          >
            <PersonaFace persona={p} size={52} />
            <span class="persona-tag">
              <strong>{p.name}</strong>
              <Stars n={p.stars} />
            </span>
            {shut && (
              <span class="persona-lock" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="12" height="12">
                  <path d="M7 10V8a5 5 0 0 1 10 0v2h1.5v10h-13V10zM9.5 10h5V8a2.5 2.5 0 0 0-5 0z" fill="currentColor" />
                </svg>
              </span>
            )}
            {mark && (
              <span class={`persona-won ${won.clean ? 'clean' : ''}`} title={mark[0].toUpperCase() + mark.slice(1)}>
                ✓
              </span>
            )}
          </Stop>
        );
      })}
      {!anyone && (
        <Stop class="road-end" style={place(ROAD_LENGTH)} {...(onPick && { type: 'button' as const, disabled: !top || !onFinish, onClick: onFinish })}>
          <span class="road-crown">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 18.5h16v2H4zM4 16.5 2.5 7l5.2 3.600L12 4l4.3 6.600L21.5 7 20 16.500z" />
            </svg>
          </span>
          <strong>{round === 'first' ? 'Rematches' : 'Champion'}</strong>
        </Stop>
      )}
    </div>
  );
}
