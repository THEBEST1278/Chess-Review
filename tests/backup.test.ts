import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_KEYS, backupName, collect, hasProgress, readBackup, restore, summarize, writeBackup } from '../src/lib/backup';
import { deviceOf } from '../src/ui/install';

function storeOf(start: Record<string, string> = {}, room = Infinity) {
  const map = new Map(Object.entries(start));
  const size = () => [...map.values()].reduce((n, v) => n + v.length, 0);
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => {
      if (size() + v.length > room) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
  };
}
const P = 'chess-review:';
const FULL = {
  [`${P}puzzles`]: JSON.stringify({ rating: 1612.4, played: 9, solved: 7, streak: 1, best: 4, seen: ['a'], missed: ['b'] }),
  [`${P}puzzleRush`]: '{"best":17,"runs":3}',
  [`${P}personaWins`]: '{"pip":{"wins":2,"clean":true},"echo":{"wins":1,"clean":false}}',
  [`${P}friendNames`]: '["Ana","Ben"]',
  [`${P}playLevel`]: '4',
  [`${P}lichessAuth`]: '{"token":"lio_secret","id":"me","name":"Me"}',
  [`${P}liveGame`]: '{"id":"abc","until":99}',
  other: '1',
};

describe('backup file', () => {
  it('comes back exactly the same on another device', () => {
    const old = storeOf(FULL);
    const file = writeBackup(collect(old), Date.UTC(2026, 11, 31));
    const { data, savedAt } = readBackup(file);
    const fresh = storeOf();
    restore(fresh, data);
    expect(savedAt).toBe(Date.UTC(2026, 11, 31));
    expect(collect(fresh)).toEqual(collect(old));
  });
  it('never holds the Lichess login or the live game', () => {
    const file = writeBackup(collect(storeOf(FULL)), 0);
    expect(file).not.toContain('lio_secret');
    expect(file).not.toMatch(/lichessAuth|liveGame/);
  });
  it('cannot set or clear them either', () => {
    const store = storeOf(FULL);
    const sneaky = JSON.stringify({ app: 'ply-chess', format: 1, data: { playLevel: 2, liveGame: null, lichessAuth: null, __proto__: { x: 1 } } });
    restore(store, readBackup(sneaky).data);
    expect(store.getItem(`${P}liveGame`)).toBe(FULL[`${P}liveGame`]);
    expect(store.getItem(`${P}lichessAuth`)).toBe(FULL[`${P}lichessAuth`]);
    expect(store.getItem('other')).toBe('1');
    expect(store.getItem(`${P}playLevel`)).toBe('2');
  });
  it('replaces what was there', () => {
    const store = storeOf(FULL);
    restore(store, { playLevel: 7 });
    expect(collect(store)).toEqual({ playLevel: 7 });
  });
  it('puts everything back when there is no room', () => {
    const store = storeOf(FULL, 700);
    const before = new Map(store.map);
    expect(() => restore(store, { playLevel: 1, mistakes: ['x'.repeat(2000)] })).toThrow('Nothing was changed');
    expect(Object.fromEntries(store.map)).toEqual(Object.fromEntries(before));
  });
  it.each([
    ['nonsense', 'a Ply backup'],
    ['[1]', 'a Ply backup'],
    ['null', 'a Ply backup'],
    ['{"app":"other","format":1,"data":{}}', 'a Ply backup'],
    ['{"app":"ply-chess","format":2,"data":{"playLevel":1}}', 'newer version'],
    ['{"app":"ply-chess","format":1,"data":{}}', 'empty'],
    ['{"app":"ply-chess","format":1,"data":{"playLevel":"x","mistakes":{}}}', 'empty'],
  ])('refuses %s', (text, why) => expect(() => readBackup(text)).toThrow(why));
  it('drops misshapen parts and keeps the rest', () => {
    expect(readBackup('{"app":"ply-chess","format":1,"data":{"playLevel":3,"mistakes":"no","boardPrefs":7}}').data).toEqual({ playLevel: 3 });
  });
  it('sums up what is in it', () => {
    expect(summarize(collect(storeOf(FULL)))).toMatchObject({ rating: 1612, solved: 7, rush: 17, beaten: 2, games: 0 });
    expect(hasProgress(summarize({}))).toBe(false);
    expect(hasProgress(summarize({ puzzleRush: { best: 2, runs: 1 } }))).toBe(true);
  });
  it('is named after the day', () => expect(backupName(new Date(2026, 0, 5))).toBe('ply-backup-2026-01-05.json'));

  it('covers every key the app saves', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f));
    const code = files.map((f) => readFileSync(`src/${f}`, 'utf8')).join('\n');
    const named = [...code.matchAll(/\b(?:load|save)(?:<[^(]*>)?\('(\w+)'/g), ...code.matchAll(/\b\w*KEY = '([\w]+)'/g), ...code.matchAll(/userKey: '(\w+)'/g)].map((m) => m[1]);
    const leftOut = ['lichessAuth', 'liveGame', 'lastBackup'];
    expect(new Set(named).size).toBeGreaterThan(25);
    expect([...new Set(named)].filter((k) => !BACKUP_KEYS.includes(k) && !leftOut.includes(k))).toEqual([]);
  });
});

describe('install steps', () => {
  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', 5, 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1', 5, 'ios'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18 Safari/605.1', 0, 'mac-safari'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140 Safari/537', 0, 'computer'],
    ['Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', 5, 'android'],
    ['Mozilla/5.0 (Windows NT 10.0; rv:130.0) Firefox/130.0', 0, 'firefox'],
  ] as const)('know %s', (agent, touch, is) => expect(deviceOf(agent, touch)).toBe(is));
});
