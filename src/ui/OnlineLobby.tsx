import { useEffect, useRef, useState } from 'preact/hooks';
import type { SiteGame } from '../lib/games';
import { gameUrl } from '../lib/lichess';
import { finishLogin, isLoginReturn, lichessUser, logout, startLogin, type LichessUser } from '../lib/lichessAuth';
import { getJson, keepStream, post, sendChallenge, stream } from '../lib/lichessPlay';
import { accountRatings, EMPTY_LOBBY, FRIEND_CLOCKS, onLobbyMessage, PAIRING_CLOCKS, speedOf, type Clock, type Lobby, type Rating, type Speed } from '../lib/online';
import { SITES } from '../lib/sites';
import { load, save } from '../lib/storage';
import { RatingCard } from './RatingCard';

interface Props {
  onOpen: (gameId: string) => void;
  onReview: (g: SiteGame, username: string) => void;
}

const ICONS = {
  pawn: 'M12 3.500a3.300 3.300 0 0 1 2.300 5.700h1.700v2h-2.200c.3 3 1.200 4.800 3.200 6.800v2.500H7V18c2-2 2.900-3.800 3.200-6.800H8v-2h1.700A3.300 3.300 0 0 1 12 3.500z',
  globe: 'M12 3.500a8.500 8.500 0 1 0 0 17a8.500 8.500 0 1 0 0-17M3.500 12h17M12 3.500c5 4.800 5 12.200 0 17M12 3.500c-5 4.800-5 12.200 0 17',
  friend: 'M9 4.500a3.500 3.500 0 1 0 0 7a3.500 3.500 0 1 0 0-7M3 19.500c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500M18.500 8.500v6M15.500 11.500h6',
  trophy: 'M8 4.500h8v5a4 4 0 0 1-8 0zM8 6H4.500c0 3 1.500 4.500 3.700 4.700M16 6h3.500c0 3-1.500 4.500-3.700 4.700M12 13.500v3.500M8.500 19.500h7M10 19.500c0-1.500.8-2.500 2-2.500s2 1 2 2.500',
  lock: 'M6 11h12v8.500H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
};

const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg class="online-icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

const PERKS: [keyof typeof ICONS, string, string][] = [
  ['globe', 'Real opponents', 'Lichess finds you someone around your level.'],
  ['trophy', 'A real rating', 'Play rated games and watch it climb.'],
  ['lock', 'Safe', 'You log in on lichess.org, so Ply never sees your password. It can only play games for you.'],
];

/** Play people on Lichess: log in, find an opponent, challenge a friend, answer challenges. */
export function OnlineLobby({ onOpen, onReview }: Props) {
  const [user, setUser] = useState<LichessUser | null>(lichessUser);
  const [busy, setBusy] = useState(isLoginReturn);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoginReturn()) return;
    finishLogin()
      .then((u) => {
        setUser(u);
        // Their own games are probably what they want to review, too.
        if (u && !load(SITES.lichess.userKey, '')) save(SITES.lichess.userKey, u.id);
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  }, []);

  if (user)
    return (
      <LoggedIn
        user={user}
        onOpen={onOpen}
        onReview={onReview}
        onLogout={(why) => {
          if (!why) logout();
          setError(why ?? null);
          setUser(null);
        }}
      />
    );

  return (
    <div class="play-setup online">
      <div class="online-hero">
        <span class="online-emblem">
          <Icon name="pawn" />
        </span>
        <h2>Play real people</h2>
        <p class="muted">On Lichess, a free chess site, right here on your own board.</p>
      </div>
      <ul class="online-perks">
        {PERKS.map(([icon, title, text]) => (
          <li key={title}>
            <Icon name={icon} />
            <span>
              <strong>{title}</strong>
              <span class="muted">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      {error && <p class="error">{error}</p>}
      <button
        class="btn btn-primary btn-lg online-go"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          startLogin().catch((e: Error) => {
            setError(e.message);
            setBusy(false);
          });
        }}
      >
        {busy ? 'Logging in…' : 'Log in with Lichess'}
      </button>
      <p class="muted online-small">
        New to Lichess?{' '}
        <a href="https://lichess.org/signup" target="_blank" rel="noopener noreferrer">
          Create a free account
        </a>
      </p>
    </div>
  );
}

type Opponent = 'anyone' | 'friend';
type Wanted = 'random' | 'white' | 'black';

interface Pick {
  opponent: Opponent;
  pairing: Clock;
  friendly: Clock;
  rated: boolean;
  name: string;
  color: Wanted;
  variant: string;
}

const DEFAULTS: Pick = { opponent: 'anyone', pairing: [10, 0], friendly: [10, 0], rated: false, name: '', color: 'random', variant: 'standard' };

/** Ignores a remembered clock that is no longer offered. */
function savedPick(): Pick {
  const p = { ...DEFAULTS, ...load<Partial<Pick>>('onlinePick', {}) };
  const known = (list: Clock[], c: Clock) => list.find((x) => String(x) === String(c)) ?? [10, 0];
  return { ...p, pairing: known(PAIRING_CLOCKS, p.pairing), friendly: known(FRIEND_CLOCKS, p.friendly) };
}

function Segment<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div class="seg seg-lg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} class={v === value ? 'on' : ''} onClick={() => onPick(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const SPEED_NAMES: Record<Speed, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical' };
const SHOWN: Speed[] = ['blitz', 'rapid', 'classical'];

/** Your ratings, with the one the next game is about lit up. Undefined while they load. */
function Ratings({ ratings, active }: { ratings: Partial<Record<Speed, Rating>> | undefined; active: Speed | null }) {
  return (
    <div class="online-ratings">
      {SHOWN.map((speed) => {
        const r = ratings?.[speed];
        return (
          <div key={speed} class={speed === active ? 'on' : ''}>
            <span>{SPEED_NAMES[speed]}</span>
            <strong>{!ratings ? '…' : r?.games ? `${r.rating}${r.unsure ? '?' : ''}` : '–'}</strong>
            <small>{!ratings ? ' ' : r?.games ? `${r.games.toLocaleString('en-US')} ${r.games === 1 ? 'game' : 'games'}` : 'No games yet'}</small>
          </div>
        );
      })}
    </div>
  );
}

/** How long the search has been going. */
function Waited() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const from = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - from) / 1000)), 500);
    return () => clearInterval(timer);
  }, []);
  return (
    <span class="online-waited" aria-hidden="true">
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}

function LoggedIn({ user, onOpen, onReview, onLogout }: { user: LichessUser; onOpen: (id: string) => void; onReview: Props['onReview']; onLogout: (why?: string) => void }) {
  const [lobby, setLobby] = useState<Lobby>(EMPTY_LOBBY);
  const [connected, setConnected] = useState(false);
  const [pick, setPick] = useState(savedPick);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The search or challenge that is out right now, and the games that were there before it. */
  const search = useRef<{ stop: AbortController; before: Set<string>; pairing: boolean } | null>(null);
  const lobbyRef = useRef(lobby);
  const up = useRef(false);
  const friendInput = useRef<HTMLInputElement>(null);
  /** Null if Lichess didn't tell. */
  const [ratings, setRatings] = useState<Partial<Record<Speed, Rating>> | null>();

  const change = (p: Partial<Pick>) => {
    const next = { ...pick, ...p };
    setPick(next);
    save('onlinePick', next);
  };
  const enter = (id: string) => {
    search.current?.stop.abort();
    search.current = null;
    onOpen(id);
  };
  const failed = (e: unknown) => {
    if ((e as { status?: number }).status === 401) onLogout((e as Error).message);
    else setError((e as Error).message);
  };

  useEffect(() => {
    const ctl = new AbortController();
    keepStream(
      '/api/stream/event',
      (msg) => {
        const next = onLobbyMessage(lobbyRef.current, msg, user.id);
        lobbyRef.current = next;
        setLobby(next);
        const s = search.current;
        const paired = s?.pairing && next.games.find((g) => g.fresh && g.playable && !s.before.has(g.id));
        if (paired) enter(paired.id);
      },
      {
        signal: ctl.signal,
        onLine: (isUp) => {
          // Lichess sends everything that is still going on again.
          if (isUp) lobbyRef.current = EMPTY_LOBBY;
          up.current = isUp;
          setConnected(isUp);
        },
        onError: failed,
      },
    );
    getJson('/api/account').then(
      (me) => !ctl.signal.aborted && setRatings(accountRatings(me)),
      () => !ctl.signal.aborted && setRatings(null),
    );
    return () => {
      ctl.abort();
      search.current?.stop.abort();
    };
  }, []);

  const cancel = () => {
    search.current?.stop.abort();
    search.current = null;
    setWaiting(null);
  };

  /** Run a search or a challenge until it leads to a game, fails or is cancelled. */
  const begin = async (text: string, pairing: boolean, run: (signal: AbortSignal) => Promise<string | null>) => {
    cancel();
    const mine = { stop: new AbortController(), before: new Set<string>(), pairing: false };
    search.current = mine;
    setError(null);
    setWaiting(text);
    try {
      // The game is announced on the lobby's line, so that has to be open first.
      while (!up.current && search.current === mine) await new Promise((r) => setTimeout(r, 100));
      if (search.current !== mine) return;
      mine.before = new Set(lobbyRef.current.games.map((g) => g.id));
      mine.pairing = pairing;
      const problem = await run(mine.stop.signal);
      if (search.current !== mine) return;
      cancel();
      if (problem) setError(problem);
    } catch (e) {
      if (search.current !== mine) return;
      cancel();
      failed(e);
    }
  };

  const findOpponent = () => {
    const [time, increment] = pick.pairing;
    begin('Looking for an opponent', true, async (signal) => {
      await stream('/api/board/seek', () => undefined, { method: 'POST', form: { rated: pick.rated, time, increment }, signal });
      // Paired: the game itself is announced in the lobby, usually before this.
      await new Promise((r) => setTimeout(r, 4000));
      return 'Nobody joined this time. Try again, or pick another time.';
    });
  };

  const challengeFriend = () => {
    const name = pick.name.trim().replace(/^@/, '');
    if (!name) {
      friendInput.current?.focus();
      return setError('Type your friend’s Lichess username first.');
    }
    const [limit, increment] = pick.friendly;
    if (name.toLowerCase() === user.id) return setError('That’s you! Type your friend’s Lichess username.');
    begin(`Waiting for ${name} to accept`, false, async (signal) => {
      try {
        const form = { rated: pick.rated && pick.variant === 'standard', 'clock.limit': limit * 60, 'clock.increment': increment, color: pick.color, variant: pick.variant };
        const { id, answer } = await sendChallenge(name, form, signal);
        if (answer !== 'accepted') return answer === 'declined' ? `${name} said no to this one.` : `${name} didn’t answer.`;
        enter(id);
        return null;
      } catch (e) {
        if ((e as { status?: number }).status === 404) return `There’s no Lichess player named “${name}”.`;
        throw e;
      }
    });
  };

  const answer = async (id: string, yes: boolean) => {
    setError(null);
    try {
      await post(`/api/challenge/${id}/${yes ? 'accept' : 'decline'}`);
      if (yes) enter(id);
      else setLobby((lobbyRef.current = { ...lobbyRef.current, challenges: lobbyRef.current.challenges.filter((c) => c.id !== id) }));
    } catch (e) {
      failed(e);
    }
  };

  const anyone = pick.opponent === 'anyone';
  const clocks = anyone ? PAIRING_CLOCKS : FRIEND_CLOCKS;
  const clock = anyone ? pick.pairing : pick.friendly;
  const speed = speedOf(clock);
  const normal = anyone || pick.variant === 'standard';
  const rated = pick.rated && normal;
  const summary = `${clock[0]}+${clock[1]} · ${normal ? SPEED_NAMES[speed] : 'Atomic'} · ${rated ? 'Rated' : 'Casual'}`;

  return (
    <>
      <form
        class="play-setup online"
        onSubmit={(e) => {
          e.preventDefault();
          if (waiting) return;
          if (anyone) findOpponent();
          else challengeFriend();
        }}
      >
        <div class="online-card">
          <div class="online-user">
            <span class="online-face" aria-hidden="true">
              {user.name[0]?.toUpperCase()}
            </span>
            <span class="online-name">
              <strong>{user.name}</strong>
              <span class="muted">
                <span class={`online-dot ${connected ? 'up' : ''}`} aria-hidden="true" />
                {connected ? 'Online on Lichess' : 'Connecting…'}
              </span>
            </span>
            <button type="button" class="btn btn-sm btn-ghost" onClick={() => onLogout()}>
              Log out
            </button>
          </div>
          {ratings !== null && <Ratings ratings={ratings} active={normal ? speed : null} />}
        </div>

        {lobby.games.map((g) => (
          <div class="resume" key={g.id}>
            <span>
              Game in progress vs <strong>{g.opponent}</strong>
            </span>
            {g.playable ? (
              <button type="button" class="btn btn-primary" onClick={() => enter(g.id)}>
                Return
              </button>
            ) : (
              <a class="btn" href={gameUrl(g.id)} target="_blank" rel="noopener noreferrer">
                On Lichess ↗
              </a>
            )}
          </div>
        ))}

        {lobby.challenges.map((c) => (
          <div class="resume challenge" key={c.id}>
            <span>
              <strong>{c.from.name}</strong>
              {c.from.rating ? ` (${c.from.rating})` : ''} challenges you
              <span class="muted">
                {c.variantName === 'Standard' ? 'Normal chess' : c.variantName} · {c.time} · {c.rated ? 'rated' : 'casual'}
                {c.color && ` · you play ${c.color === 'w' ? 'White' : 'Black'}`}
                {!c.playable && ' · can’t be played in Ply'}
              </span>
            </span>
            <span class="challenge-actions">
              {c.playable && (
                <button type="button" class="btn btn-primary" onClick={() => answer(c.id, true)}>
                  Accept
                </button>
              )}
              <button type="button" class="btn" onClick={() => answer(c.id, false)}>
                Decline
              </button>
            </span>
          </div>
        ))}

        {waiting ? (
          <div class="online-waiting" role="status">
            <span class="online-radar" aria-hidden="true">
              <Icon name="pawn" />
            </span>
            <strong>{waiting}</strong>
            <span class="online-summary">{summary}</span>
            <Waited />
            <span class="muted">{anyone ? 'This can take a minute. Keep this page open.' : 'They can accept in Ply, on lichess.org or in the Lichess app.'}</span>
            <button type="button" class="btn" onClick={cancel}>
              Cancel
            </button>
          </div>
        ) : (
          <>
            <div class="online-who" role="radiogroup" aria-label="Opponent">
              {(
                [
                  ['anyone', 'globe', 'Anyone', 'Someone near your level'],
                  ['friend', 'friend', 'A friend', 'Invite them by username'],
                ] as const
              ).map(([opponent, icon, title, text]) => (
                <button
                  key={opponent}
                  type="button"
                  role="radio"
                  aria-checked={pick.opponent === opponent}
                  class={pick.opponent === opponent ? 'on' : ''}
                  onClick={() => {
                    setError(null);
                    change({ opponent });
                  }}
                >
                  <Icon name={icon} />
                  <strong>{title}</strong>
                  <span>{text}</span>
                </button>
              ))}
            </div>
            {!anyone && (
              <label class="friend-name online-friend">
                <span class="search-at" aria-hidden="true">
                  @
                </span>
                <input
                  ref={friendInput}
                  value={pick.name}
                  maxLength={30}
                  placeholder="Friend’s Lichess username"
                  aria-label="Friend’s Lichess username"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck={false}
                  onInput={(e) => {
                    setError(null);
                    change({ name: (e.target as HTMLInputElement).value });
                  }}
                />
              </label>
            )}
            <div class="setup-row">
              <span class="setup-label">Time · minutes + seconds per move</span>
              <div class="online-clocks" role="radiogroup" aria-label="Clock">
                {clocks.map((c) => (
                  <button key={String(c)} type="button" role="radio" aria-checked={String(c) === String(clock)} class={String(c) === String(clock) ? 'on' : ''} onClick={() => change(anyone ? { pairing: c } : { friendly: c })}>
                    <strong>
                      {c[0]}+{c[1]}
                    </strong>
                    <span>{SPEED_NAMES[speedOf(c)]}</span>
                  </button>
                ))}
              </div>
            </div>
            {!anyone && (
              <>
                <div class="setup-row">
                  <span class="setup-label">Play as</span>
                  <Segment
                    label="Your color"
                    value={pick.color}
                    options={[
                      ['white', 'White'],
                      ['random', 'Random'],
                      ['black', 'Black'],
                    ]}
                    onPick={(color) => change({ color })}
                  />
                </div>
                <div class="setup-row">
                  <span class="setup-label">Rules</span>
                  <Segment
                    label="Rules"
                    value={pick.variant}
                    options={[
                      ['standard', 'Normal'],
                      ['atomic', 'Atomic'],
                    ]}
                    onPick={(variant) => change({ variant })}
                  />
                </div>
              </>
            )}
            {normal && (
              <label class="switch online-rated">
                <Icon name="trophy" />
                <span>
                  <strong>{rated ? 'Rated game' : 'Casual game'}</strong>
                  <span class="muted">{rated ? `Counts for your ${SPEED_NAMES[speed]} rating` : 'Your rating stays the same'}</span>
                </span>
                <input type="checkbox" checked={pick.rated} aria-label="Rated game" onChange={(e) => change({ rated: (e.target as HTMLInputElement).checked })} />
                <span class="switch-track" aria-hidden="true" />
              </label>
            )}
            <button class="btn btn-primary btn-lg online-go" type="submit">
              <span>{anyone ? 'Find an opponent' : 'Send challenge'}</span>
              <small>{summary}</small>
            </button>
          </>
        )}
        {error && (
          <p class="error" role="alert">
            {error}
          </p>
        )}
      </form>
      {!waiting && ratings !== undefined && <RatingCard user={user} now={ratings ?? {}} speed={normal ? speed : 'rapid'} onReview={onReview} />}
    </>
  );
}
