/** Live Lichess games and challenges, from the messages Lichess sends. No network and no screen in here. */
import type { Color } from './types';

type Json = Record<string, any>;
export type Side = 'white' | 'black';
export const letter = (s: Side): Color => (s === 'white' ? 'w' : 'b');

/** Kinds of chess Ply can play on Lichess, by Lichess's name. The value is Ply's own variant, if it is one. */
export const ONLINE_VARIANTS: Record<string, string | undefined> = { standard: undefined, atomic: 'atomic' };
const LIVE_SPEEDS = ['bullet', 'blitz', 'rapid', 'classical'];

export interface OnlinePlayer {
  id: string;
  name: string;
  title?: string;
  rating?: number;
}

export interface OnlineGame {
  id: string;
  variant: string;
  rated: boolean;
  speed: string;
  clock: { initial: number; increment: number } | null;
  createdAt: number;
  players: Record<Color, OnlinePlayer>;
  state: GameState;
  /** The opponent left; the win can be claimed at this time. */
  gone: { claimAt: number } | null;
}

export interface GameState {
  moves: string[];
  /** Milliseconds left when the message arrived. */
  time: Record<Color, number>;
  receivedAt: number;
  status: string;
  winner: Color | null;
  draw: Record<Color, boolean>;
  takeback: Record<Color, boolean>;
  /** The game is called off if the next player hasn't made a first move by then. */
  firstMoveBy: number | null;
}

function player(p: Json | undefined): OnlinePlayer {
  return {
    id: p?.id ?? '',
    name: p?.name ?? (p?.aiLevel ? `Stockfish level ${p.aiLevel}` : 'Anonymous'),
    title: p?.title ?? undefined,
    rating: p?.rating ?? undefined,
  };
}

/** Lichess can write castling as the king taking its own rook; Ply writes the two-square king move. */
export function plainCastling(moves: string[]): string[] {
  const moved = new Set<string>();
  return moves.map((uci) => {
    const from = uci.slice(0, 2);
    // Until something first leaves e1 (or e8), that is the king, and it can only get to the corner by castling.
    const castles = !moved.has(from) && ['e1h1', 'e1a1', 'e8h8', 'e8a8'].includes(uci);
    moved.add(from);
    return castles ? from + (uci[2] === 'h' ? 'g' : 'c') + uci[3] : uci;
  });
}

function gameState(s: Json, now: number): GameState {
  return {
    moves: plainCastling(String(s.moves ?? '').split(' ').filter(Boolean)),
    time: { w: Number(s.wtime) || 0, b: Number(s.btime) || 0 },
    receivedAt: now,
    status: String(s.status ?? 'started'),
    winner: s.winner === 'white' ? 'w' : s.winner === 'black' ? 'b' : null,
    draw: { w: !!s.wdraw, b: !!s.bdraw },
    takeback: { w: !!s.wtakeback, b: !!s.btakeback },
    firstMoveBy: s.expiration ? now + s.expiration.millisToMove - s.expiration.idleMillis : null,
  };
}

/** The game after a message from its stream. */
export function onGameMessage(game: OnlineGame | null, msg: Json, now: number): OnlineGame | null {
  if (msg.type === 'gameFull') {
    return {
      id: msg.id,
      variant: msg.variant?.key ?? 'standard',
      rated: !!msg.rated,
      speed: msg.speed ?? '',
      clock: msg.clock ? { initial: msg.clock.initial, increment: msg.clock.increment } : null,
      createdAt: msg.createdAt ?? now,
      players: { w: player(msg.white), b: player(msg.black) },
      state: gameState(msg.state ?? {}, now),
      gone: null,
    };
  }
  if (!game) return null;
  if (msg.type === 'gameState') return { ...game, state: gameState(msg, now) };
  if (msg.type === 'opponentGone') return { ...game, gone: msg.gone ? { claimAt: now + (msg.claimWinInSeconds ?? 0) * 1000 } : null };
  return game;
}

export interface ChatLine {
  from: string;
  text: string;
}

/** A chat message between the players, if that is what this is. */
export function chatLine(msg: Json): ChatLine | null {
  return msg.type === 'chatLine' && msg.room === 'player' && typeof msg.text === 'string' ? { from: String(msg.username ?? ''), text: msg.text } : null;
}

/** The chat so far, as Lichess lists it. */
export function chatHistory(json: unknown): ChatLine[] {
  if (!Array.isArray(json)) return [];
  return json.filter((l) => typeof l?.text === 'string').map((l) => ({ from: String(l.user ?? ''), text: l.text }));
}

export const isLive = (s: GameState) => s.status === 'started' || s.status === 'created';

/** Whose clock is ticking. Clocks stand still until both players have moved. */
export function runningClock(s: GameState): Color | null {
  if (!isLive(s) || s.moves.length < 2) return null;
  return s.moves.length % 2 === 0 ? 'w' : 'b';
}

export function timeLeft(s: GameState, color: Color, now: number): number {
  return Math.max(0, s.time[color] - (runningClock(s) === color ? now - s.receivedAt : 0));
}

/** "12:05", and "0:08.4" when it gets tight. */
export function clockText(ms: number): string {
  const tight = ms < 10_000;
  const s = tight ? Math.floor(ms / 100) / 10 : Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600);
  const min = Math.floor((s % 3600) / 60);
  const sec = tight ? (s % 60).toFixed(1).padStart(4, '0') : String(Math.floor(s % 60)).padStart(2, '0');
  return h ? `${h}:${String(min).padStart(2, '0')}:${sec}` : `${min}:${sec}`;
}

export interface OnlineResult {
  winner: Color | null;
  /** Called off before it began; counts for nobody. */
  aborted: boolean;
  text: string;
}

export function onlineResult(game: OnlineGame, you: Color): OnlineResult | null {
  const { status, winner } = game.state;
  if (isLive(game.state)) return null;
  if (status === 'aborted' || status === 'noStart') return { winner: null, aborted: true, text: status === 'noStart' ? 'Someone didn’t make their first move' : 'The game was called off' };
  const loser = winner && (winner === 'w' ? 'b' : 'w');
  const who = (c: Color) => (c === you ? 'You' : game.players[c].name);
  const by: Record<string, string> = {
    mate: 'Checkmate',
    resign: loser ? `${who(loser)} resigned` : 'Resignation',
    timeout: loser ? `${who(loser)} left the game` : 'Both players left',
    outoftime: loser ? `${who(loser)} ran out of time` : 'Out of time, but not enough pieces to win',
    stalemate: 'Draw by stalemate',
    draw: 'Draw',
    insufficientMaterialClaim: 'Draw: not enough pieces to win',
    cheat: 'Lichess found that a player had cheated',
    variantEnd: game.variant === 'atomic' && winner ? 'The king blew up' : 'Game over',
  };
  return { winner, aborted: false, text: by[status] ?? 'Game over' };
}

export interface Challenge {
  id: string;
  from: OnlinePlayer;
  rated: boolean;
  variant: string;
  variantName: string;
  time: string;
  /** The color you would get; null if that is up to chance. */
  color: Color | null;
  /** Ply knows the rules and the clock is one it can play. */
  playable: boolean;
  url: string;
}

export interface RunningGame {
  id: string;
  opponent: string;
  /** Can be played here (normal or atomic chess, on a clock that isn't too fast). */
  playable: boolean;
  /** Paired just now, nobody has moved yet. */
  fresh: boolean;
}

export interface Lobby {
  challenges: Challenge[];
  games: RunningGame[];
}

export const EMPTY_LOBBY: Lobby = { challenges: [], games: [] };

function challengeOf(c: Json, compat: Json | undefined): Challenge {
  const t = c.timeControl ?? {};
  const variant = c.variant?.key ?? 'standard';
  return {
    id: c.id,
    from: player(c.challenger),
    rated: !!c.rated,
    variant,
    variantName: c.variant?.name ?? 'Standard',
    time: t.show ?? (typeof t.limit === 'number' ? `${t.limit / 60}+${t.increment ?? 0}` : t.daysPerTurn ? `${t.daysPerTurn} days a move` : 'no clock'),
    color: c.finalColor && c.color !== 'random' ? (c.finalColor === 'white' ? 'b' : 'w') : null,
    playable: variant in ONLINE_VARIANTS && LIVE_SPEEDS.includes(c.speed) && compat?.board !== false,
    url: typeof c.url === 'string' ? c.url : '',
  };
}

/** The lobby after a message from the event stream. */
export function onLobbyMessage(lobby: Lobby, msg: Json, myId: string): Lobby {
  const without = <T extends { id: string }>(list: T[], id: string) => list.filter((x) => x.id !== id);
  const c = msg.challenge as Json | undefined;
  const g = msg.game as Json | undefined;
  switch (msg.type) {
    case 'challenge':
      // The stream also repeats challenges you sent.
      if (!c?.id || c.challenger?.id === myId) return lobby;
      return { ...lobby, challenges: [...without(lobby.challenges, c.id), challengeOf(c, msg.compat)] };
    case 'challengeCanceled':
    case 'challengeDeclined':
      return c?.id ? { ...lobby, challenges: without(lobby.challenges, c.id) } : lobby;
    case 'gameStart': {
      const id = g?.gameId ?? g?.id;
      if (!id) return lobby;
      const game: RunningGame = {
        id,
        opponent: g!.opponent?.username ?? 'Anonymous',
        playable: (g!.variant?.key ?? 'standard') in ONLINE_VARIANTS && LIVE_SPEEDS.includes(g!.speed) && g!.compat?.board !== false,
        fresh: !g!.hasMoved && !g!.lastMove,
      };
      // Correspondence games go on for days and are better played on Lichess itself.
      const games = LIVE_SPEEDS.includes(g!.speed) ? [...without(lobby.games, id), game] : lobby.games;
      return { challenges: without(lobby.challenges, id), games };
    }
    case 'gameFinish':
      return { ...lobby, games: without(lobby.games, g?.gameId ?? g?.id) };
    default:
      return lobby;
  }
}

/** Clocks as [minutes, seconds added per move]. Lichess only pairs strangers here in rapid games or slower. */
export type Clock = [number, number];
export const PAIRING_CLOCKS: Clock[] = [[5, 5], [10, 0], [10, 5], [15, 10], [30, 0], [30, 20]];
export const FRIEND_CLOCKS: Clock[] = [[3, 2], [5, 0], [5, 3], [10, 0], [15, 10], [30, 0]];

export type Speed = 'bullet' | 'blitz' | 'rapid' | 'classical';

/** Lichess sorts games by how long a side gets for 40 moves (https://lichess.org/faq#time-controls). */
export function speedOf([minutes, increment]: Clock): Speed {
  const seconds = minutes * 60 + increment * 40;
  return seconds < 180 ? 'bullet' : seconds < 480 ? 'blitz' : seconds < 1500 ? 'rapid' : 'classical';
}

export interface Rating {
  rating: number;
  games: number;
  /** Lichess isn't sure of it yet, and shows it with a question mark. */
  unsure: boolean;
}

/** A player's ratings by speed, from their Lichess account. */
export function accountRatings(account: unknown): Partial<Record<Speed, Rating>> {
  const perfs = (account as Json | null)?.perfs as Json | undefined;
  const out: Partial<Record<Speed, Rating>> = {};
  for (const speed of LIVE_SPEEDS as Speed[]) {
    const p = perfs?.[speed];
    if (typeof p?.rating === 'number') out[speed] = { rating: p.rating, games: Number(p.games) || 0, unsure: !!p.prov };
  }
  return out;
}
