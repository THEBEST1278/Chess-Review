import { useEffect, useState } from 'preact/hooks';
import { load, save } from '../lib/storage';

/** Board look and feel, saved in this browser and applied live. */

export interface BoardTheme {
  id: string;
  name: string;
  light: string;
  dark: string;
}

export const BOARD_THEMES: BoardTheme[] = [
  { id: 'slate', name: 'Slate', light: '#dfe4e9', dark: '#8195a8' },
  { id: 'wood', name: 'Wood', light: '#f0d9b5', dark: '#b58863' },
  { id: 'green', name: 'Tournament', light: '#eeeed2', dark: '#769656' },
  { id: 'blue', name: 'Ocean', light: '#dee3e6', dark: '#5f87a9' },
  { id: 'purple', name: 'Amethyst', light: '#e9e1f3', dark: '#8a6db1' },
  { id: 'coral', name: 'Coral', light: '#f6e4d4', dark: '#d07b62' },
  { id: 'ice', name: 'Ice', light: '#eef4f8', dark: '#a7c3d6' },
  { id: 'midnight', name: 'Midnight', light: '#9aa7b8', dark: '#4b5868' },
  { id: 'sand', name: 'Sand', light: '#f3e9cf', dark: '#c9a86a' },
  { id: 'mono', name: 'Newsprint', light: '#f2f2f2', dark: '#9a9a9a' },
];

export interface PieceSet {
  id: string;
  name: string;
  author: string;
  license: string;
}

/** cburnett ships with chessground; the rest are vendored in public/pieces (from lichess-org/lila). */
export const PIECE_SETS: PieceSet[] = [
  { id: 'cburnett', name: 'Classic', author: 'Colin M.L. Burnett', license: 'GPLv2+' },
  { id: 'merida', name: 'Merida', author: 'Armando Hernandez Marroquin', license: 'GPLv2+' },
  { id: 'chessnut', name: 'Chessnut', author: 'Alexis Luengas', license: 'Apache 2.0' },
  { id: 'mpchess', name: 'MPChess', author: 'Maxime Chupin', license: 'GPLv3+' },
  { id: 'fantasy', name: 'Fantasy', author: 'Maurizio Monge', license: 'MIT' },
  { id: 'spatial', name: 'Spatial', author: 'Maurizio Monge', license: 'MIT' },
  { id: 'celtic', name: 'Celtic', author: 'Maurizio Monge', license: 'MIT' },
  { id: 'rhosgfx', name: 'Pixel', author: 'RhosGFX', license: 'CC0 1.0' },
  { id: 'shapes', name: 'Shapes', author: 'flugsio', license: 'CC BY-SA 4.0' },
];

export type AnimationSpeed = 'off' | 'fast' | 'normal' | 'slow';
export const ANIMATION_MS: Record<AnimationSpeed, number> = { off: 0, fast: 100, normal: 180, slow: 320 };

/** How the 3D board looks (`look`: light and dark squares, White, Black; for the picker). All but Classic bring their own board. */
export const SKINS_3D = [
  { id: 'classic', name: 'Classic', look: ['#dfe4e9', '#8195a8', '#f3e8d2', '#2f343d'] },
  { id: 'atomic', name: 'Atomic', look: ['#b9e487', '#2c7d33', '#f4f1de', '#59615d'] },
  { id: 'emerald', name: 'Emerald', look: ['#e6cb90', '#0f6b3a', '#f08a2c', '#19c45a'] },
  { id: 'ruby', name: 'Ruby', look: ['#b3aaa2', '#a01228', '#ffd685', '#e0203c'] },
  { id: 'seaglass', name: 'Sea Glass', look: ['#bfe0d6', '#2f7867', '#ffffff', '#0f9c83'] },
  { id: 'cosmos', name: 'Cosmos', look: ['#2b3a78', '#0b0f24', '#ffb84d', '#4d9bff'] },
] as const;
export type Skin3D = (typeof SKINS_3D)[number]['id'];

export interface BoardPrefs {
  view3d: boolean;
  skin3d: Skin3D;
  theme: string; // a BOARD_THEMES id, or 'custom'
  customLight: string;
  customDark: string;
  pieces: string;
  coordinates: boolean;
  legalMoves: boolean;
  highlightLastMove: boolean;
  arrows: boolean;
  evalBar: boolean;
  badges: boolean;
  animation: AnimationSpeed;
  premoves: boolean;
  /** In games, a move waits for a ✓. */
  confirmMoves: boolean;
  /** In games, pawns become queens without asking. */
  autoQueen: boolean;
  sounds: boolean;
}

export const DEFAULT_PREFS: BoardPrefs = {
  view3d: false,
  skin3d: 'classic',
  theme: 'slate',
  customLight: '#e8dcc8',
  customDark: '#7a5c48',
  pieces: 'cburnett',
  coordinates: true,
  legalMoves: true,
  highlightLastMove: true,
  arrows: true,
  evalBar: true,
  badges: true,
  animation: 'normal',
  premoves: true,
  confirmMoves: false,
  autoQueen: false,
  sounds: true,
};

const KEY = 'boardPrefs';
const HEX = /^#[0-9a-f]{6}$/i;

/** Saved prefs, with anything unknown or malformed falling back to the default. */
export function sanitize(raw: unknown): BoardPrefs {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof BoardPrefs, unknown>>;
  const bool = (k: keyof BoardPrefs) => (typeof r[k] === 'boolean' ? (r[k] as boolean) : (DEFAULT_PREFS[k] as boolean));
  const color = (k: 'customLight' | 'customDark') => (typeof r[k] === 'string' && HEX.test(r[k] as string) ? (r[k] as string) : DEFAULT_PREFS[k]);
  return {
    view3d: bool('view3d'),
    skin3d: SKINS_3D.find((s) => s.id === r.skin3d)?.id ?? DEFAULT_PREFS.skin3d,
    theme: r.theme === 'custom' || BOARD_THEMES.some((t) => t.id === r.theme) ? (r.theme as string) : DEFAULT_PREFS.theme,
    customLight: color('customLight'),
    customDark: color('customDark'),
    pieces: PIECE_SETS.some((p) => p.id === r.pieces) ? (r.pieces as string) : DEFAULT_PREFS.pieces,
    coordinates: bool('coordinates'),
    legalMoves: bool('legalMoves'),
    highlightLastMove: bool('highlightLastMove'),
    arrows: bool('arrows'),
    evalBar: bool('evalBar'),
    badges: bool('badges'),
    premoves: bool('premoves'),
    confirmMoves: bool('confirmMoves'),
    autoQueen: bool('autoQueen'),
    sounds: bool('sounds'),
    animation: (['off', 'fast', 'normal', 'slow'] as const).includes(r.animation as AnimationSpeed) ? (r.animation as AnimationSpeed) : DEFAULT_PREFS.animation,
  };
}

export function boardColors(p: BoardPrefs): { light: string; dark: string } {
  if (p.theme === 'custom') return { light: p.customLight, dark: p.customDark };
  const t = BOARD_THEMES.find((x) => x.id === p.theme) ?? BOARD_THEMES[0];
  return { light: t.light, dark: t.dark };
}

const ROLES: [string, string][] = [
  ['king', 'K'],
  ['queen', 'Q'],
  ['rook', 'R'],
  ['bishop', 'B'],
  ['knight', 'N'],
  ['pawn', 'P'],
];

/** CSS that swaps chessground's piece images for a vendored set (empty for the built-in set). */
export function pieceSetCss(setId: string, base: string): string {
  if (setId === 'cburnett') return '';
  const rules: string[] = [];
  for (const [color, c] of [
    ['white', 'w'],
    ['black', 'b'],
  ]) {
    for (const [role, r] of ROLES) {
      const url = new URL(`pieces/${setId}/${c}${r}.svg`, base).href;
      rules.push(`html[data-pieces="${setId}"] .cg-wrap piece.${role}.${color}{background-image:url("${url}")}`);
    }
  }
  return rules.join('\n');
}

let current: BoardPrefs = sanitize(load(KEY, null));
const listeners = new Set<(p: BoardPrefs) => void>();

function apply(p: BoardPrefs) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const { light, dark } = boardColors(p);
  root.style.setProperty('--board-light', light);
  root.style.setProperty('--board-dark', dark);
  root.dataset.pieces = p.pieces;
  root.dataset.lastmove = p.highlightLastMove ? 'on' : 'off';
  let style = document.getElementById('piece-set-css');
  if (!style) {
    style = document.createElement('style');
    style.id = 'piece-set-css';
    document.head.appendChild(style);
  }
  style.textContent = pieceSetCss(p.pieces, document.baseURI);
}

export function initBoardPrefs(): void {
  apply(current);
}

export function getBoardPrefs(): BoardPrefs {
  return current;
}

export function setBoardPrefs(patch: Partial<BoardPrefs>): void {
  current = sanitize({ ...current, ...patch });
  save(KEY, current);
  apply(current);
  for (const l of [...listeners]) l(current);
}

export function useBoardPrefs(): BoardPrefs {
  const [p, setP] = useState(current);
  useEffect(() => {
    listeners.add(setP);
    setP(current);
    return () => void listeners.delete(setP);
  }, []);
  return p;
}
