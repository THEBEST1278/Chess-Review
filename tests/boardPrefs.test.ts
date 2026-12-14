import { describe, expect, it } from 'vitest';
import { BOARD_THEMES, DEFAULT_PREFS, PIECE_SETS, boardColors, pieceSetCss, sanitize } from '../src/ui/boardPrefs';
import { existsSync } from 'node:fs';

describe('board preferences', () => {
  it('falls back to defaults for missing or malformed saved data', () => {
    expect(sanitize(null)).toEqual(DEFAULT_PREFS);
    const bad = sanitize({ theme: 'nope', pieces: '../../evil', customLight: 'red;}', coordinates: 'yes', animation: 'warp' });
    expect(bad.theme).toBe('slate');
    expect(bad.pieces).toBe('cburnett');
    expect(bad.customLight).toBe(DEFAULT_PREFS.customLight);
    expect(bad.coordinates).toBe(true);
    expect(bad.animation).toBe('normal');
  });
  it('keeps valid choices, including custom colors', () => {
    const p = sanitize({ ...DEFAULT_PREFS, theme: 'custom', customLight: '#112233', customDark: '#445566', pieces: 'merida', evalBar: false });
    expect(boardColors(p)).toEqual({ light: '#112233', dark: '#445566' });
    expect(p.pieces).toBe('merida');
    expect(p.evalBar).toBe(false);
    expect(boardColors({ ...p, theme: 'wood' })).toEqual({ light: '#f0d9b5', dark: '#b58863' });
  });
  it('generates piece CSS for all 12 pieces, and none for the built-in set', () => {
    expect(pieceSetCss('cburnett', 'https://x.test/app/')).toBe('');
    const css = pieceSetCss('merida', 'https://x.test/app/');
    expect(css.split('\n')).toHaveLength(12);
    expect(css).toContain('html[data-pieces="merida"] .cg-wrap piece.knight.black{background-image:url("https://x.test/app/pieces/merida/bN.svg")}');
  });
  it('ships every piece image it offers', () => {
    for (const s of PIECE_SETS) for (const c of 'wb') for (const r of 'KQRBNP') expect(existsSync(`public/pieces/${s.id}/${c}${r}.svg`), `${s.id} ${c}${r}`).toBe(true);
    expect(new Set(BOARD_THEMES.map((t) => t.id)).size).toBe(BOARD_THEMES.length);
  });
});
