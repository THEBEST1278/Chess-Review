import { useEffect, useRef, useState } from 'preact/hooks';
import { gameUrl } from '../lib/lichess';
import { finishLogin, isLoginReturn, lichessUser, logout, startLogin, type LichessUser } from '../lib/lichessAuth';
import { keepStream, post, stream } from '../lib/lichessPlay';
import { EMPTY_LOBBY, FRIEND_CLOCKS, onLobbyMessage, PAIRING_CLOCKS, type Clock, type Lobby } from '../lib/online';
import { SITES } from '../lib/sites';
import { load, save } from '../lib/storage';

interface Props {
  onOpen: (gameId: string) => void;
}

/** Play people on Lichess: log in, find an opponent, challenge a friend, answer challenges. */
export function OnlineLobby({ onOpen }: Props) {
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
        onLogout={(why) => {
          if (!why) logout();
          setError(why ?? null);
          setUser(null);
        }}
      />
    );

  return (
    <div class="play-setup online">
      <p class="muted setup-blurb">Play real people on Lichess, a free chess site, right here on your own board.</p>
      {error && <p class="error">{error}</p>}
      <button
        class="btn btn-primary btn-lg"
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
        You log in on lichess.org, so Ply never sees your password. It can only play games for you.{' '}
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

function LoggedIn({ user, onOpen, onLogout }: { user: LichessUser; onOpen: (id: string) => void; onLogout: (why?: string) => void }) {
  const [lobby, setLobby] = useState<Lobby>(EMPTY_LOBBY);
  const [connected, setConnected] = useState(false);
  const [pick, setPick] = useState(savedPick);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The search or challenge that is out right now, and the games that were there before it. */
  const search = useRef<{ stop: AbortController; before: Set<string>; pairing: boolean } | null>(null);
  const lobbyRef = useRef(lobby);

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
        onLine: (up) => {
          // Lichess sends everything that is still going on again.
          if (up) lobbyRef.current = EMPTY_LOBBY;
          setConnected(up);
        },
        onError: failed,
      },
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
    const mine = (search.current = { stop: new AbortController(), before: new Set(lobbyRef.current.games.map((g) => g.id)), pairing });
    setError(null);
    setWaiting(text);
    try {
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
    begin(`Looking for an opponent · ${time}+${increment}`, true, async (signal) => {
      await stream('/api/board/seek', () => undefined, { method: 'POST', form: { rated: pick.rated, time, increment }, signal });
      // Paired: the game itself is announced in the lobby, usually before this.
      await new Promise((r) => setTimeout(r, 4000));
      return 'Nobody joined this time. Try again, or pick another time.';
    });
  };

  const challengeFriend = () => {
    const name = pick.name.trim().replace(/^@/, '');
    const [limit, increment] = pick.friendly;
    if (name.toLowerCase() === user.id) return setError('That’s you! Type your friend’s Lichess username.');
    begin(`Waiting for ${name} to accept`, false, async (signal) => {
      let id = '';
      let done = '';
      const withdraw = () => id && !done && post(`/api/challenge/${id}/cancel`).catch(() => undefined);
      signal.addEventListener('abort', withdraw);
      try {
        await stream(
          `/api/challenge/${encodeURIComponent(name)}`,
          (msg) => {
            const c = (msg.challenge ?? msg) as { id?: unknown };
            if (typeof c.id === 'string') id = c.id;
            if (typeof msg.done === 'string') done = msg.done;
          },
          {
            method: 'POST',
            form: { rated: pick.rated && pick.variant === 'standard', 'clock.limit': limit * 60, 'clock.increment': increment, color: pick.color, variant: pick.variant, keepAliveStream: true },
            signal,
          },
        );
      } catch (e) {
        if ((e as { status?: number }).status === 404) return `There’s no Lichess player named “${name}”.`;
        throw e;
      }
      if (done === 'accepted' && id) {
        enter(id);
        return null;
      }
      return done === 'declined' ? `${name} said no to this one.` : `${name} didn’t answer.`;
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

  return (
    <form
      class="play-setup online"
      onSubmit={(e) => {
        e.preventDefault();
        if (waiting) return;
        if (anyone) findOpponent();
        else challengeFriend();
      }}
    >
      <div class="online-user">
        <span class={`online-dot ${connected ? 'up' : ''}`} aria-hidden="true" />
        <span class="online-name">
          <strong>{user.name}</strong> <span class="muted">{connected ? 'on Lichess' : 'connecting…'}</span>
        </span>
        <button type="button" class="btn btn-sm btn-ghost" onClick={() => onLogout()}>
          Log out
        </button>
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
          <span class="online-spinner" aria-hidden="true" />
          <strong>{waiting}</strong>
          <span class="muted">{anyone ? 'This can take a minute. Keep this page open.' : 'They can accept in Ply, on lichess.org or in the Lichess app.'}</span>
          <button type="button" class="btn" onClick={cancel}>
            Cancel
          </button>
        </div>
      ) : (
        <>
          <Segment
            label="Opponent"
            value={pick.opponent}
            options={[
              ['anyone', 'Anyone'],
              ['friend', 'A friend'],
            ]}
            onPick={(opponent) => {
              setError(null);
              change({ opponent });
            }}
          />
          {!anyone && (
            <label class="friend-name online-friend">
              <span class="search-at" aria-hidden="true">
                @
              </span>
              <input
                value={pick.name}
                maxLength={30}
                placeholder="Friend’s Lichess username"
                aria-label="Friend’s Lichess username"
                autocomplete="off"
                autocapitalize="off"
                spellcheck={false}
                onInput={(e) => change({ name: (e.target as HTMLInputElement).value })}
              />
            </label>
          )}
          <div class="setup-row">
            <span class="setup-label">Minutes + seconds per move</span>
            <div class="online-clocks" role="radiogroup" aria-label="Clock">
              {clocks.map((c) => (
                <button key={String(c)} type="button" role="radio" aria-checked={String(c) === String(clock)} class={`chip ${String(c) === String(clock) ? 'on' : ''}`} onClick={() => change(anyone ? { pairing: c } : { friendly: c })}>
                  {c[0]}+{c[1]}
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
          {(anyone || pick.variant === 'standard') && (
            <label class="switch">
              <input type="checkbox" checked={pick.rated} onChange={(e) => change({ rated: (e.target as HTMLInputElement).checked })} />
              <span class="switch-track" aria-hidden="true" />
              Rated: counts for your Lichess rating
            </label>
          )}
          <button class="btn btn-primary btn-lg" type="submit" disabled={!connected || (!anyone && !pick.name.trim())}>
            {anyone ? 'Find an opponent' : 'Send challenge'}
          </button>
        </>
      )}
      {error && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
