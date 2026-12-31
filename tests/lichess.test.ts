import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatTimeControl, outcomeFor, playerColor } from '../src/lib/games';
import { fetchLichessGames, LICHESS_PAGE, parseLichessGame, parseLichessPage, ratingChange, signed } from '../src/lib/lichess';
import { parseGame } from '../src/lib/pgn';
import { SITES, siteOfUrl } from '../src/lib/sites';

// Follows the example in Lichess's API docs (games-apiGamesUserJson).
const PGN = '[Event "casual blitz game"]\n[Site "https://lichess.org/game/iet0Heir"]\n[White "Lance5500"]\n[Black "Rooster983"]\n[Result "1-0"]\n\n1. e4 { [%clk 0:05:00] } 1... e6 { [%clk 0:05:00] } 2. d4 1-0\n';
const game = (over: Record<string, unknown> = {}) => ({
  id: 'iet0Heir',
  rated: false,
  variant: 'standard',
  speed: 'blitz',
  perf: 'blitz',
  createdAt: 1796156195394,
  lastMoveAt: 1796156580174,
  status: 'mate',
  players: { white: { user: { name: 'Lance5500', title: 'LM', id: 'lance5500' }, rating: 2550 }, black: { user: { name: 'Rooster983', id: 'rooster983' }, rating: 1600 } },
  winner: 'white',
  moves: 'e4 e6 d4',
  clock: { initial: 300, increment: 3, totalTime: 420 },
  pgn: PGN,
  ...over,
});
const lines = (...g: unknown[]) => g.map((x) => JSON.stringify(x)).join('\n') + '\n';

afterEach(() => vi.unstubAllGlobals());

describe('Lichess games', () => {
  it('reads players, result, clock and address', () => {
    const g = parseLichessGame(game())!;
    expect(g).toMatchObject({ url: 'https://lichess.org/game/iet0Heir', timeClass: 'blitz', rated: false, endTime: 1796156580 });
    expect(g.white).toMatchObject({ username: 'Lance5500', rating: 2550 });
    expect(playerColor(g, 'rooster983')).toBe('b');
    expect(outcomeFor(g, 'w')).toBe('win');
    expect(outcomeFor(g, 'b')).toBe('loss');
    expect(formatTimeControl(g.timeControl)).toBe('5 | 3');
    expect(parseGame(g.pgn).plies).toHaveLength(3);
  });
  it('knows draws, other speeds, the computer and nameless players', () => {
    const drawn = parseLichessGame(game({ winner: undefined, status: 'draw', speed: 'correspondence', clock: undefined, daysPerTurn: 3 }))!;
    expect(outcomeFor(drawn, 'w')).toBe('draw');
    expect(formatTimeControl(drawn.timeControl)).toBe('3 days');
    const odd = parseLichessGame(game({ speed: 'ultraBullet', clock: undefined, players: { white: { aiLevel: 3 }, black: {} } }))!;
    expect([odd.timeClass, odd.white.username, odd.black.username, formatTimeControl(odd.timeControl)]).toEqual(['bullet', 'Stockfish level 3', 'Anonymous', 'No clock']);
  });
  it('leaves out variants, empty games and broken lines', () => {
    const page = parseLichessPage(lines(game(), game({ variant: 'atomic' }), game({ moves: '' })) + '{"id": "cut o');
    expect(page.games).toHaveLength(1);
    expect(page.until).toBeNull();
    expect(() => parseLichessPage('<html>')).toThrow(/could not be read/);
  });
  it('asks for the next page from just before the oldest game', async () => {
    const full = Array.from({ length: LICHESS_PAGE }, (_, i) => game({ id: `g${i}`, createdAt: 2_000_000_000_000 - i }));
    const fetchMock = vi.fn(async (_url: string) => new Response(lines(...full)));
    vi.stubGlobal('fetch', fetchMock);
    const signal = new AbortController().signal;
    const first = await (await SITES.lichess.start('lance5500', signal))!.load(signal);
    expect(first.games).toHaveLength(LICHESS_PAGE);
    await first.next!.load(signal);
    const url = new URL(fetchMock.mock.calls[1][0]);
    expect(url.origin + url.pathname).toBe('https://lichess.org/api/games/user/lance5500');
    expect(url.searchParams.get('until')).toBe(String(2_000_000_000_000 - LICHESS_PAGE));
  });
  it('explains errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));
    await expect(fetchLichessGames('Nobody')).rejects.toThrow('No Lichess player named "Nobody"');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 429 })));
    await expect(fetchLichessGames('a')).rejects.toThrow(/Wait a minute/);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('x'))));
    await expect(fetchLichessGames('a')).rejects.toThrow(/reach Lichess/);
  });
  it('tells sites apart by address', () => {
    expect(siteOfUrl('https://lichess.org/game/iet0Heir')?.name).toBe('Lichess');
    expect(siteOfUrl('https://www.chess.com/game/live/1')?.name).toBe('Chess.com');
    expect(siteOfUrl('?')).toBeUndefined();
  });
});

describe('rating changes', () => {
  it('are read for both sides, also when nothing changed', () => {
    const game = (w: unknown, b: unknown) => JSON.stringify({ players: { white: { rating: 1500, ratingDiff: w }, black: { rating: 1600, ratingDiff: b } } });
    expect(ratingChange(game(8, -7))).toEqual({ w: 8, b: -7 });
    expect(ratingChange(game(0, 0))).toEqual({ w: 0, b: 0 });
  });
  it('are missing in casual games, or while Lichess is still working them out', () => {
    expect(['{"players":{"white":{"rating":1500},"black":{"rating":1600}}}', '{}', '', 'null'].map(ratingChange)).toEqual([null, null, null, null]);
  });
  it('are written with their sign', () => expect([12, -9, 0].map(signed)).toEqual(['+12', '−9', '±0']));
});
