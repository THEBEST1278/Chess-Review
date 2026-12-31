import { afterEach, describe, expect, it, vi } from 'vitest';
import { challengeOf, isLoginReturn } from '../src/lib/lichessAuth';
import { lineReader } from '../src/lib/lichessPlay';
import { accountRatings, chatHistory, chatLine, clockText, EMPTY_LOBBY, FRIEND_CLOCKS, onGameMessage, onLobbyMessage, onlineResult, PAIRING_CLOCKS, plainCastling, runningClock, speedOf, timeLeft, type OnlineGame } from '../src/lib/online';

// Messages follow the examples in Lichess's API docs.
const state = (over = {}) => ({ type: 'gameState', moves: '', wtime: 300000, btime: 300000, winc: 0, binc: 0, status: 'started', ...over });
const full = (over = {}) => ({
  id: 'umaa1cYl', type: 'gameFull', variant: { key: 'standard', name: 'Standard', short: 'Std' }, speed: 'blitz', rated: false, createdAt: 1796185037532,
  white: { id: 'kenneth', name: 'Kenneth', title: null, rating: 716 }, black: { id: 'salma', name: 'Salma', title: null, rating: 752 },
  initialFen: 'startpos', clock: { initial: 300000, increment: 0 }, state: state(over),
});
const start = (over = {}) => onGameMessage(null, full(over), 1000) as OnlineGame;

afterEach(() => vi.unstubAllGlobals());

describe('a live game', () => {
  it('follows the stream', () => {
    let g = start();
    expect(g.players.b).toMatchObject({ name: 'Salma', rating: 752 });
    g = onGameMessage(g, state({ moves: 'e2e4 e7e5', wtime: 299000, bdraw: true }), 5000)!;
    expect(g.state.moves).toEqual(['e2e4', 'e7e5']);
    expect(g.state.draw).toEqual({ w: false, b: true });
    g = onGameMessage(g, { type: 'opponentGone', gone: true, claimWinInSeconds: 8 }, 6000)!;
    expect(g.gone).toEqual({ claimAt: 14000 });
    expect(onGameMessage(g, { type: 'opponentGone', gone: false }, 7000)!.gone).toBeNull();
    expect(onGameMessage(g, { type: 'chatLine', text: 'hi' }, 7000)).toBe(g);
  });
  it('runs the clock of the player to move, once both have moved', () => {
    expect(runningClock(start({ moves: 'e2e4' }).state)).toBeNull();
    const s = start({ moves: 'e2e4 e7e5' }).state;
    expect(runningClock(s)).toBe('w');
    expect([timeLeft(s, 'w', 3000), timeLeft(s, 'b', 3000), timeLeft(s, 'w', 9e9)]).toEqual([298000, 300000, 0]);
    expect(runningClock(start({ moves: 'e2e4 e7e5', status: 'resign' }).state)).toBeNull();
  });
  it('writes clocks', () => {
    expect([600000, 59400, 9960, 3000, 0, 5400000].map(clockText)).toEqual(['10:00', '1:00', '0:09.9', '0:03.0', '0:00.0', '1:30:00']);
  });
  it('turns king-takes-rook castling into a king move, and nothing else', () => {
    expect(plainCastling(['e1h1', 'e8a8'])).toEqual(['e1g1', 'e8c8']);
    expect(plainCastling(['e1g1', 'f1e1', 'e1a1'])).toEqual(['e1g1', 'f1e1', 'e1a1']);
  });
  it('explains how it ended', () => {
    const end = (over: object) => onlineResult(start(over), 'w');
    expect(end({})).toBeNull();
    expect(end({ status: 'outoftime', winner: 'white' })).toMatchObject({ winner: 'w', text: 'Salma ran out of time' });
    expect(end({ status: 'resign', winner: 'black' })).toMatchObject({ winner: 'b', text: 'You resigned' });
    expect(end({ status: 'draw' })).toMatchObject({ winner: null, aborted: false });
    expect(end({ status: 'aborted' })).toMatchObject({ aborted: true });
  });
});

describe('chat', () => {
  it('reads messages between the players only', () => {
    expect(chatLine({ type: 'chatLine', room: 'player', username: 'Kenneth', text: 'Good luck' })).toEqual({ from: 'Kenneth', text: 'Good luck' });
    expect(chatLine({ type: 'chatLine', room: 'spectator', username: 'x', text: 'y' })).toBeNull();
    expect(chatLine(state())).toBeNull();
    expect(chatHistory([{ text: 'Good luck', user: 'kenneth' }, {}])).toEqual([{ from: 'kenneth', text: 'Good luck' }]);
    expect(chatHistory({ error: 'x' })).toEqual([]);
  });
});

describe('the lobby', () => {
  const challenge = (over = {}) => ({
    type: 'challenge',
    challenge: { id: 'cMB4MrbB', url: 'https://lichess.org/cMB4MrbB', challenger: { name: 'Adriana', id: 'adriana', rating: 737 }, variant: { key: 'standard', name: 'Standard' }, rated: false, speed: 'rapid', timeControl: { type: 'clock', limit: 600, increment: 5, show: '10+5' }, color: 'white', finalColor: 'white', ...over },
    compat: { bot: false, board: true },
  });
  const game = (over = {}) => ({ type: 'gameStart', game: { gameId: 'iCy8DD3K', color: 'white', lastMove: '', variant: { key: 'standard' }, speed: 'rapid', hasMoved: false, opponent: { id: 'aaron', username: 'Aaron' }, compat: { bot: false, board: true }, ...over } });
  it('lists and drops challenges', () => {
    const l = onLobbyMessage(EMPTY_LOBBY, challenge(), 'me');
    expect(l.challenges[0]).toMatchObject({ time: '10+5', color: 'b', playable: true, from: { name: 'Adriana' } });
    expect(onLobbyMessage(l, { type: 'challengeCanceled', challenge: { id: 'cMB4MrbB' } }, 'me').challenges).toEqual([]);
    expect(onLobbyMessage(EMPTY_LOBBY, challenge(), 'adriana').challenges).toEqual([]);
    expect(onLobbyMessage(EMPTY_LOBBY, challenge({ variant: { key: 'chess960', name: 'Chess960' } }), 'me').challenges[0].playable).toBe(false);
  });
  it('lists live games until they finish', () => {
    const l = onLobbyMessage(EMPTY_LOBBY, game(), 'me');
    expect(l.games).toEqual([{ id: 'iCy8DD3K', opponent: 'Aaron', playable: true, fresh: true }]);
    expect(onLobbyMessage(EMPTY_LOBBY, game({ speed: 'correspondence' }), 'me').games).toEqual([]);
    expect(onLobbyMessage(l, { type: 'gameFinish', game: { gameId: 'iCy8DD3K' } }, 'me').games).toEqual([]);
  });
});

describe('talking to Lichess', () => {
  it('puts cut-up lines back together', () => {
    const got: unknown[] = [];
    const read = lineReader((m) => got.push(m));
    ['{"a":', '1}\n\n{"b":2}\n{"c"', ':3}', '\nnonsense\n'].forEach(read);
    expect(got).toEqual([{ a: 1 }, { b: 2 }, { c: 3 }]);
  });
  it('makes the PKCE challenge of RFC 7636', async () => {
    expect(await challengeOf('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });
  it('recognises coming back from the login page', () => {
    expect([isLoginReturn('?code=a&state=b'), isLoginReturn('?error=access_denied&state=b'), isLoginReturn('?code=a'), isLoginReturn('')]).toEqual([true, true, false, false]);
  });
});

describe('clocks to pick', () => {
  it('are sorted into speeds like on Lichess', () => {
    expect(([[1, 0], [3, 2], [5, 3], [5, 5], [8, 0], [15, 10], [30, 0]] as [number, number][]).map(speedOf)).toEqual(['bullet', 'blitz', 'blitz', 'rapid', 'rapid', 'rapid', 'classical']);
  });
  it('are only ones Lichess allows', () => {
    expect(PAIRING_CLOCKS.map(speedOf).filter((s) => s === 'bullet' || s === 'blitz')).toEqual([]);
    expect(FRIEND_CLOCKS.map(speedOf)).not.toContain('bullet');
  });
});

describe('account ratings', () => {
  it('are read per speed, and survive an odd answer', () => {
    expect(accountRatings({ perfs: { rapid: { games: 12, rating: 1503, prov: true }, blitz: { games: 90, rating: 1610 }, puzzle: { rating: 2000 } } })).toEqual({
      blitz: { rating: 1610, games: 90, unsure: false },
      rapid: { rating: 1503, games: 12, unsure: true },
    });
    expect([null, {}, { perfs: { rapid: {} } }].map(accountRatings)).toEqual([{}, {}, {}]);
  });
});
