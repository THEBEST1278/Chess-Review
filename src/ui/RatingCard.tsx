import { useEffect, useRef, useState } from 'preact/hooks';
import { ONLINE_WIN } from '../lib/badges';
import { formatTimeControl, outcomeFor, playerColor, type SiteGame } from '../lib/games';
import { fetchRatingHistory, fetchRecentRated, signed } from '../lib/lichess';
import type { LichessUser } from '../lib/lichessAuth';
import type { Rating, Speed } from '../lib/online';
import { DAY_MS, inRange, rangesFor, ratingTicks, SPEEDS, type History, type Point, type Range } from '../lib/ratings';
import { addFeat } from './feats';

const NAMES: Record<Speed, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical' };
const RANGES: Record<Range, [button: string, text: string]> = { month: ['Month', 'in 30 days'], year: ['Year', 'in a year'], all: ['All', 'since you started'] };
const RESULTS = { win: ['W', 'Won'], loss: ['L', 'Lost'], draw: ['D', 'Drew'] } as const;
const HEIGHT = 170;
const PAD = { left: 40, right: 12, top: 10, bottom: 10 };

const day = (at: number, zone?: string) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: Date.now() - at > 300 * DAY_MS ? 'numeric' : undefined, timeZone: zone });

interface Props {
  user: LichessUser;
  /** The ratings right now. */
  now: Partial<Record<Speed, Rating>>;
  /** Shown first, if there is anything to show for it. */
  speed: Speed;
  onReview: (g: SiteGame, username: string) => void;
}

/** Your Lichess rating over time, and your last rated games with what each one brought. */
export function RatingCard({ user, now, speed, onReview }: Props) {
  const [history, setHistory] = useState<History | null>(null);
  const [games, setGames] = useState<SiteGame[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [picked, setPicked] = useState<Speed | null>(null);
  const [range, setRange] = useState<Range | null>(null);

  useEffect(() => {
    const ctl = new AbortController();
    // One after the other, as Lichess asks.
    (async () => {
      try {
        setHistory(await fetchRatingHistory(user.id, ctl.signal));
        const recent = await fetchRecentRated(user.id, ctl.signal);
        setGames(recent);
        if (recent.some((g) => { const you = playerColor(g, user.id); return !!you && outcomeFor(g, you) === 'win'; })) addFeat(ONLINE_WIN);
        setState('ready');
      } catch {
        if (!ctl.signal.aborted) setState('failed');
      }
    })();
    return () => ctl.abort();
  }, []);

  if (!history) return state === 'failed' ? <p class="muted rating-note">Your rating graph couldn’t be loaded from Lichess right now.</p> : null;
  const speeds = SPEEDS.filter((s) => history[s]);
  if (!speeds.length) {
    return (
      <section class="card stats-card rating-card">
        <h3>Your rating</h3>
        <span class="muted">Play a rated game, and your rating graph starts here.</span>
      </section>
    );
  }
  const shown = picked ?? (speeds.includes(speed) ? speed : speeds.reduce((a, b) => (history[b]!.at(-1)!.at > history[a]!.at(-1)!.at ? b : a)));
  const today = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const points = history[shown]!;
  const ranges = rangesFor(points, today);
  // The closest look that still has a line in it.
  const over = range && ranges.includes(range) ? range : (ranges.find((r) => inRange(points, r, today).length > 3) ?? 'all');
  const line = inRange(points, over, today, now[shown]);
  const current = line[line.length - 1].rating;
  const change = current - line[0].rating;

  return (
    <section class="card stats-card rating-card">
      <div class="rating-head">
        <h3>Your rating</h3>
        {speeds.length > 1 && (
          <div class="seg" role="radiogroup" aria-label="Speed">
            {speeds.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={s === shown} class={s === shown ? 'on' : ''} onClick={() => setPicked(s)}>
                {NAMES[s]}
              </button>
            ))}
          </div>
        )}
      </div>
      <div class="rating-now">
        <strong>{current}</strong>
        <span>
          {speeds.length === 1 && `${NAMES[shown]} · `}
          <span class={`rating-diff ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>{signed(change)}</span> {RANGES[over][1]} · highest {Math.max(...points.map((p) => p.rating), current)}
        </span>
      </div>
      {line.length > 1 ? <Graph key={shown + over} points={line} name={NAMES[shown]} /> : <span class="muted">One more day of rated games, and there is a line to draw.</span>}
      {ranges.length > 1 && (
        <div class="seg rating-ranges" role="radiogroup" aria-label="How far back">
          {ranges.map((r) => (
            <button key={r} type="button" role="radio" aria-checked={r === over} class={r === over ? 'on' : ''} onClick={() => setRange(r)}>
              {RANGES[r][0]}
            </button>
          ))}
        </div>
      )}
      {games.length > 0 && (
        <>
          <h3>Last rated games</h3>
          <ul class="rating-games">
            {games.map((g) => {
              const you = playerColor(g, user.name) ?? 'w';
              const [me, rival] = you === 'w' ? [g.white, g.black] : [g.black, g.white];
              const outcome = outcomeFor(g, you);
              return (
                <li key={g.url}>
                  <button type="button" onClick={() => onReview(g, user.name)} title="Review this game">
                    <span class={`rating-result is-${outcome}`} role="img" aria-label={RESULTS[outcome][1]}>
                      {RESULTS[outcome][0]}
                    </span>
                    <span class="rating-rival">
                      <strong>
                        {rival.username} {rival.rating > 0 && <span class="muted">{rival.rating}</span>}
                      </strong>
                      <span class="muted">
                        {NAMES[g.timeClass as Speed] ?? g.timeClass} · {formatTimeControl(g.timeControl)} · {day(g.endTime * 1000)}
                      </span>
                    </span>
                    {me.ratingDiff !== undefined && <span class={`rating-diff ${me.ratingDiff > 0 ? 'up' : me.ratingDiff < 0 ? 'down' : ''}`}>{signed(me.ratingDiff)}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function Graph({ points, name }: { points: Point[]; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    let frame = 0;
    const watch = new ResizeObserver(([entry]) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(Math.round(entry.contentRect.width)));
    });
    setWidth(box.current!.clientWidth);
    watch.observe(box.current!);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, []);

  const ticks = ratingTicks(points.map((p) => p.rating));
  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const [from, to] = [points[0].at, points[points.length - 1].at];
  const x = (at: number) => PAD.left + ((at - from) / (to - from || 1)) * (width - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((high - v) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const point = (clientX: number) => {
    const at = clientX - box.current!.getBoundingClientRect().left;
    setHover(points.reduce((best, p, i) => (Math.abs(x(p.at) - at) < Math.abs(x(points[best].at) - at) ? i : best), 0));
  };
  const path = points.map((p) => `${x(p.at).toFixed(1)},${y(p.rating).toFixed(1)}`).join('L');
  const p = hover === null ? null : points[hover];
  const last = points[points.length - 1];
  return (
    <div
      ref={box}
      class="stats-chart rating-chart"
      role="img"
      tabIndex={0}
      aria-label={`${name} rating from ${points[0].rating} on ${day(from, 'UTC')} to ${last.rating} now.`}
      onPointerMove={(e) => point(e.clientX)}
      onPointerDown={(e) => point(e.clientX)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHover(null)}
      onBlur={() => setHover(null)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        if (!step) return;
        e.preventDefault();
        setHover(Math.max(0, Math.min(points.length - 1, (hover ?? points.length) + step)));
      }}
    >
      {width > 0 && (
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
          {ticks.map((v) => (
            <g key={v}>
              <line class="stats-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
              <text class="stats-tick" x={PAD.left - 8} y={y(v) + 4} text-anchor="end">
                {v}
              </text>
            </g>
          ))}
          <path class="rating-area" d={`M${path}L${x(to).toFixed(1)},${y(low)}L${x(from).toFixed(1)},${y(low)}Z`} />
          {p && <line class="stats-cross" x1={x(p.at)} x2={x(p.at)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          <path class="rating-line" d={`M${path}`} />
          <circle class="rating-dot" cx={x((p ?? last).at)} cy={y((p ?? last).rating)} r="5" />
        </svg>
      )}
      {p && (
        <div class="graph-tip stats-tip" style={{ left: `${Math.min(Math.max(x(p.at), 60), width - 60)}px` }}>
          <span>
            <strong>{p.rating}</strong>
          </span>
          <small>{day(p.at, 'UTC')}</small>
        </div>
      )}
    </div>
  );
}
