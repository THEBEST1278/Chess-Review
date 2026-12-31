import { useEffect, useRef, useState } from 'preact/hooks';
import type { EngineFlavor } from '../engine/pool';
import { average, byOpening, ENOUGH_MOVES, slipRates, tally, trend, type GameStat, type Tally } from '../lib/stats';
import { load, save } from '../lib/storage';
import { CheckGames } from './train/CheckGames';
import { forgetStats, loadStats } from './train/progress';

const PLAYER_KEY = 'statsPlayer';
const RANGES = [20, 50] as const;
const OPENINGS_SHOWN = 6;
const PHASE_NAMES = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' };
const RESULT_NAMES = { win: 'Won', draw: 'Drew', loss: 'Lost' };

const percent = (x: number) => `${Math.round(x * 100)}%`;
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

export function Stats({ flavor }: { flavor: EngineFlavor }) {
  const [all, setAll] = useState(loadStats);
  const [picked, setPicked] = useState<string | null>(() => load(PLAYER_KEY, null));
  const [range, setRange] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const count = (p: string) => all.filter((s) => s.player === p).length;
  const players = [...new Set(all.map((s) => s.player))].sort((a, b) => count(b) - count(a));
  const player = picked && players.includes(picked) ? picked : players[0];
  const mine = all.filter((s) => s.player === player);
  const games = range ? mine.slice(-range) : mine;

  const check = <CheckGames label="Add your last games" flavor={flavor} onBusy={setBusy} onDone={() => setAll(loadStats())} />;
  if (!player) {
    return (
      <div class="play-setup">
        <span class="muted">Every game you review counts here: your accuracy, your openings, and where you slip. Or let Ply look through your latest games.</span>
        {check}
      </div>
    );
  }
  return (
    <div class="stats">
      {(players.length > 1 || mine.length > RANGES[0]) && (
        <div class="stats-filters">
          {players.length > 1 && (
            <div class="chips train-chips" role="group" aria-label="Player">
              {players.map((p) => (
                <button
                  key={p}
                  type="button"
                  class={`chip ${p === player ? 'on' : ''}`}
                  aria-pressed={p === player}
                  onClick={() => {
                    setPicked(p);
                    save(PLAYER_KEY, p);
                    setConfirm(false);
                  }}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
          {mine.length > RANGES[0] && (
            <div class="chips train-chips" role="group" aria-label="Games">
              {[null, ...RANGES.filter((n) => n < mine.length)].map((n) => (
                <button key={n ?? 0} type="button" class={`chip ${n === range ? 'on' : ''}`} aria-pressed={n === range} onClick={() => setRange(n)}>
                  {n ? `Last ${n}` : 'All games'}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <Overview games={games} />
      <Accuracy games={games} />
      <Phases games={games} />
      <Openings key={player} games={games} />
      <div class="card stats-card">{check}</div>
      {!busy && (
        <button
          class={`btn btn-sm ${confirm ? 'btn-danger' : 'btn-ghost'}`}
          onClick={() => {
            if (!confirm) return setConfirm(true);
            forgetStats(player);
            setConfirm(false);
            setAll(loadStats());
          }}
        >
          {confirm ? 'Really delete them?' : `Delete the stats of ${player}`}
        </button>
      )}
    </div>
  );
}

function Overview({ games }: { games: GameStat[] }) {
  const t = tally(games);
  return (
    <div class="card train-stats stats-tiles">
      <span>
        <strong>{games.length}</strong> game{games.length === 1 ? '' : 's'}
      </span>
      <span>
        <strong>{average(games.map((g) => g.accuracy))?.toFixed(1)}</strong> accuracy
      </span>
      {t.played > 0 && (
        <span>
          <strong>{percent(t.win / t.played)}</strong> won
        </span>
      )}
    </div>
  );
}

const HEIGHT = 170;
const PAD = { left: 30, right: 12, top: 10, bottom: 8 };

function Accuracy({ games }: { games: GameStat[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(480);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    let frame = 0;
    const watch = new ResizeObserver(([entry]) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setWidth(Math.round(entry.contentRect.width)));
    });
    if (box.current) watch.observe(box.current);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [games.length > 1]);

  if (games.length < 2) {
    return (
      <section class="card stats-card">
        <h3>Accuracy over time</h3>
        <span class="muted">One more game and there is something to draw.</span>
      </section>
    );
  }
  const averages = trend(games);
  const floor = Math.min(80, Math.floor(Math.min(...games.map((g) => g.accuracy)) / 20) * 20);
  const ticks = Array.from({ length: (100 - floor) / 20 + 1 }, (_, i) => floor + i * 20);
  const x = (i: number) => PAD.left + (i / (games.length - 1)) * (width - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((100 - v) / (100 - floor)) * (HEIGHT - PAD.top - PAD.bottom);
  const hover = at !== null && at < games.length ? at : null;
  const point = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const i = Math.round(((clientX - rect.left - PAD.left) / (width - PAD.left - PAD.right)) * (games.length - 1));
    setAt(Math.max(0, Math.min(games.length - 1, i)));
  };
  const g = hover === null ? null : games[hover];
  return (
    <section class="card stats-card">
      <h3>Accuracy over time</h3>
      <div class="stats-legend">
        <span>
          <i class="key-dot" /> A game
        </span>
        <span>
          <i class="key-line" /> Average of the last 5
        </span>
      </div>
      <div
        ref={box}
        class="stats-chart"
        role="img"
        tabIndex={0}
        aria-label="Accuracy of each game, oldest first. The table below has the same numbers."
        onPointerMove={(e) => point(e.clientX)}
        onPointerDown={(e) => point(e.clientX)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          setAt(Math.max(0, Math.min(games.length - 1, (hover ?? games.length) + step)));
        }}
      >
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true">
          {ticks.map((v) => (
            <g key={v}>
              <line class="stats-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
              <text class="stats-tick" x={PAD.left - 8} y={y(v) + 4} text-anchor="end">
                {v}
              </text>
            </g>
          ))}
          {hover !== null && <line class="stats-cross" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
          {games.map((s, i) => (
            <circle key={s.id} class={`stats-dot ${i === hover ? 'on' : ''}`} cx={x(i)} cy={y(s.accuracy)} r={i === hover ? 5 : 4} />
          ))}
          <path class="stats-line" d={`M${averages.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('L')}`} />
        </svg>
        {g && hover !== null && (
          <div class="graph-tip stats-tip" style={{ left: `${Math.min(Math.max(x(hover), 92), width - 92)}px` }}>
            <span>
              <strong>{g.accuracy.toFixed(1)}</strong> · average {averages[hover].toFixed(1)}
            </span>
            <small>
              {day(g.at)} · {g.result && `${RESULT_NAMES[g.result]} `}vs {g.rival}
            </small>
          </div>
        )}
      </div>
      <details class="stats-table">
        <summary>Show as a table</summary>
        <div>
          <table>
            <thead>
              <tr>
                <th>Played</th>
                <th>Against</th>
                <th>Result</th>
                <th>Accuracy</th>
                <th>Average</th>
              </tr>
            </thead>
            <tbody>
              {games
                .map((s, i) => (
                  <tr key={s.id}>
                    <td>{day(s.at)}</td>
                    <td>{s.rival}</td>
                    <td>{s.result ? RESULT_NAMES[s.result] : '–'}</td>
                    <td>{s.accuracy.toFixed(1)}</td>
                    <td>{averages[i].toFixed(1)}</td>
                  </tr>
                ))
                .reverse()}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

function Phases({ games }: { games: GameStat[] }) {
  const rows = slipRates(games);
  const known = rows.filter((r) => r.rate !== null).sort((a, b) => b.rate! - a.rate!);
  const worst = known.length > 1 && known[0].rate! > known[1].rate! ? known[0] : null;
  const top = Math.max(10, ...known.map((r) => r.rate!));
  return (
    <section class="card stats-card">
      <h3>{worst ? `You slip most in the ${worst.phase}` : 'Where you slip'}</h3>
      <span class="muted">Mistakes, blunders and missed chances in every 100 of your moves</span>
      <div class="stats-bars">
        {rows.map((r) => (
          <div key={r.phase} class="stats-bar" title={`${r.slips} in ${r.moves} moves`}>
            <span>{PHASE_NAMES[r.phase]}</span>
            {r.rate === null ? (
              <small class="muted">
                Needs {ENOUGH_MOVES} moves, has {r.moves}
              </small>
            ) : (
              <span class="stats-track">
                <i style={{ width: `${(r.rate / top) * 100}%` }} />
                <strong>{r.rate.toFixed(1)}</strong>
              </span>
            )}
          </div>
        ))}
      </div>
      <small class="muted">The opening is your first 10 moves. The endgame starts when 6 or fewer pieces are left, not counting kings and pawns.</small>
    </section>
  );
}

function Openings({ games }: { games: GameStat[] }) {
  const [more, setMore] = useState(false);
  const rows = byOpening(games);
  if (!rows.length) return null;
  return (
    <section class="card stats-card">
      <h3>Your openings</h3>
      <div class="stats-legend">
        {(['win', 'draw', 'loss'] as const).map((r) => (
          <span key={r}>
            <i class={`key-box stats-${r}`} /> {RESULT_NAMES[r]}
          </span>
        ))}
      </div>
      <div class="stats-openings">
        {(more ? rows : rows.slice(0, OPENINGS_SHOWN)).map((o) => (
          <div key={o.color + o.name} class="stats-opening">
            <span class="stats-opening-name">
              <span class={`piece-dot piece-dot-${o.color}`} title={`As ${o.color === 'w' ? 'White' : 'Black'}`} />
              {o.name}
            </span>
            <span class="stats-record" title={`Average accuracy ${o.accuracy.toFixed(1)}`}>
              {recordText(o)}
            </span>
            <span class="stats-split" aria-hidden="true">
              {(['win', 'draw', 'loss'] as const).map((r) => o[r] > 0 && <i key={r} class={`stats-${r}`} style={{ flexGrow: o[r] }} />)}
            </span>
          </div>
        ))}
      </div>
      {rows.length > OPENINGS_SHOWN && (
        <button class="btn btn-sm" onClick={() => setMore(!more)}>
          {more ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
    </section>
  );
}

/** "3 won, 1 drew, 2 lost" */
const recordText = (t: Tally) => (['win', 'draw', 'loss'] as const).flatMap((r) => (t[r] ? [`${t[r]} ${RESULT_NAMES[r].toLowerCase()}`] : [])).join(', ');
