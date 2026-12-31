import type { ComponentChildren } from 'preact';
import type { Persona } from '../config/personas';

const eyes = (y: number, gap: number, r = 2.6, look = 0) =>
  [-1, 1].map((s) => (
    <g key={s}>
      <circle cx={24 + s * gap} cy={y} r={r + 1.6} fill="#fff" />
      <circle cx={24 + s * gap + look} cy={y + 0.4} r={r} fill="#1b1d22" />
      <circle cx={24 + s * gap + look + 0.9} cy={y - 0.6} r={r * 0.32} fill="#fff" />
    </g>
  ));
const line = (d: string, color = '#1b1d22', width = 1.8) => <path d={d} fill="none" stroke={color} stroke-width={width} stroke-linecap="round" stroke-linejoin="round" />;

const FACES: Record<string, ComponentChildren> = {
  // A cat who is sure she is a queen.
  dottie: (
    <>
      <path d="M10 25 11 12l9 6zM38 25 37 12l-9 6z" fill="#fbe3ee" />
      <path d="M13 20l.6-4 3.4 2.4zM35 20l-.6-4-3.4 2.4z" fill="#ef8fb8" />
      <ellipse cx="24" cy="29" rx="15" ry="13" fill="#fbe3ee" />
      <path d="M16 15 14 5l6 4 4-6 4 6 6-4-2 10z" fill="#ffd257" stroke="#c78a1b" stroke-width="1.2" stroke-linejoin="round" />
      {eyes(28, 6.5)}
      <path d="M22.4 33h3.2L24 35z" fill="#ef8fb8" />
      {line('M20.5 36.500q1.8 2 3.5 0q1.7 2 3.5 0')}
      {line('M6 31l6 1M6 36l6-1M42 31l-6 1M42 36l-6-1', '#d9a4bd', 1.2)}
    </>
  ),
  // A parrot.
  echo: (
    <>
      <path d="M22 10q-2-7 4-8q-1 4 3 3q4 0 3 6z" fill="#ffd257" />
      <ellipse cx="24" cy="27" rx="15" ry="17" fill="#8fe06f" />
      <ellipse cx="15.5" cy="23" rx="7" ry="8" fill="#e9fbdc" />
      <ellipse cx="32.5" cy="23" rx="7" ry="8" fill="#e9fbdc" />
      {eyes(22, 8, 2.8)}
      <path d="M18 27q6-7 12 0q0 9-6 12q-6-3-6-12z" fill="#f28a2e" />
      {line('M18.8 31q5.2 2.5 10.4 0', '#a9551a')}
    </>
  ),
  // A hamster with full cheeks.
  gobbles: (
    <>
      <circle cx="12" cy="13" r="5.5" fill="#f3cf9d" /><circle cx="36" cy="13" r="5.5" fill="#f3cf9d" />
      <circle cx="12" cy="13" r="2.8" fill="#e79a94" /><circle cx="36" cy="13" r="2.8" fill="#e79a94" />
      <ellipse cx="24" cy="26" rx="15" ry="15" fill="#f3cf9d" />
      <circle cx="13" cy="32" r="8.5" fill="#fff0d8" /><circle cx="35" cy="32" r="8.5" fill="#fff0d8" />
      <ellipse cx="24" cy="34" rx="7" ry="6" fill="#fff0d8" />
      {eyes(22, 6.5)}
      <ellipse cx="24" cy="28.5" rx="2" ry="1.5" fill="#b0625a" />
      {line('M24 30v2M20.5 33q3.5 2 7 0')}
      <path d="M22 34h4v4h-4z" fill="#fff" stroke="#d6c5a8" stroke-width=".8" />
    </>
  ),
  // A chick in a helmet.
  pip: (
    <>
      <ellipse cx="24" cy="29" rx="15" ry="14" fill="#fff3a6" />
      <path d="M9.5 23Q10 8 24 8t14.5 15q-14.5-5-29 0z" fill="#7c8794" />
      <path d="M8 24q16-6 32 0" fill="none" stroke="#566170" stroke-width="3" stroke-linecap="round" />
      <circle cx="24" cy="6.5" r="3" fill="#7c8794" />
      {eyes(28, 7)}
      <path d="M20 32.500h8L24 38z" fill="#f28a2e" />
      <circle cx="12.5" cy="34" r="2.2" fill="#f6b48f" /><circle cx="35.5" cy="34" r="2.2" fill="#f6b48f" />
    </>
  ),
  // A small dragon.
  blaze: (
    <>
      <path d="M12 17 8 4l11 8zM36 17 40 4l-11 8z" fill="#ffe2a8" />
      <path d="M24 3l4 8h-8z" fill="#ffb02e" />
      <path d="M9 24q0-14 15-14t15 14q0 6-4 9q-2 9-11 9t-11-9q-4-3-4-9z" fill="#ff8a4c" />
      <ellipse cx="24" cy="34" rx="9" ry="6.5" fill="#ffc08a" />
      {eyes(24, 7)}
      {line('M11.5 18.500l8 3M36.5 18.500l-8 3', '#7c2413', 2.6)}
      <circle cx="21" cy="32" r="1.2" fill="#7c2413" /><circle cx="27" cy="32" r="1.2" fill="#7c2413" />
      {line('M18.5 36q5.5 3.5 11 0', '#7c2413')}
      <path d="M20 36.800l1.5 3 1.3-2.500zM28 36.800l-1.5 3-1.3-2.500z" fill="#fff" />
    </>
  ),
  // A tortoise under his shell.
  rocky: (
    <>
      <path d="M4 27Q5 6 24 6t20 21z" fill="#a9855c" />
      <path d="M17 13h14l4 8-4 6H17l-4-6z" fill="#c7a274" />
      {line('M17 13l-5-3M31 13l5-3M13 21l-8 2M35 21l8 2', '#7d5f3e', 1.6)}
      <ellipse cx="24" cy="32" rx="12.5" ry="11.5" fill="#b7dba0" />
      {eyes(30, 6)}
      <path d="M13.5 29.500q4.5-4 9 0zM25.5 29.500q4.5-4 9 0z" fill="#95c07c" />
      {line('M19.5 37.500h9')}
    </>
  ),
  // A fox in a tie.
  sam: (
    <>
      <path d="M7 24 8 6l12 8zM41 24 40 6l-12 8z" fill="#ffa45c" />
      <path d="M10.5 17l.7-6 5 3.800zM37.5 17l-.7-6-5 3.800z" fill="#4a2a1c" />
      <path d="M6 22q18-18 36 0q-4 12-18 19Q10 34 6 22z" fill="#ffa45c" />
      <path d="M6 22q9 0 13 8l5 11Q10 34 6 22zM42 22q-9 0-13 8l-5 11q14-7 18-19z" fill="#fff3e4" />
      {eyes(24, 7, 2.3, 1)}
      <path d="M12.5 22.500q4.5-4 9 0zM26.5 22.500q4.5-4 9 0z" fill="#ffa45c" />
      <ellipse cx="24" cy="35" rx="2.6" ry="2" fill="#2a1a14" />
      {line('M22 39q3.5 1.5 6-1.5')}
      <path d="M21 42h6l2 6H19z" fill="#2f63b8" />
    </>
  ),
  // An owl with a crown and a monocle.
  baroness: (
    <>
      <path d="M8 22 7 10l9 5h16l9-5-1 12z" fill="#d9ccf5" />
      <ellipse cx="24" cy="29" rx="16.5" ry="15" fill="#d9ccf5" />
      <path d="M16 13V4l4.5 4L24 2l3.5 6L32 4v9z" fill="#ffd257" stroke="#c78a1b" stroke-width="1.2" stroke-linejoin="round" />
      <circle cx="24" cy="6.5" r="1.4" fill="#e2436a" />
      <circle cx="16.5" cy="26" r="7.5" fill="#fff" /><circle cx="31.5" cy="26" r="7.5" fill="#fff" />
      <circle cx="17" cy="26.5" r="3.4" fill="#3a1e6d" /><circle cx="31" cy="26.5" r="3.4" fill="#3a1e6d" />
      <circle cx="18" cy="25.3" r="1" fill="#fff" /><circle cx="32" cy="25.3" r="1" fill="#fff" />
      <circle cx="31.5" cy="26" r="8" fill="none" stroke="#e8b83c" stroke-width="1.7" />
      {line('M39 29q2 6-1 12', '#e8b83c', 1.2)}
      {line('M9 19.500l12.5 2.500M39 19.5 26.5 22', '#6a4bb0', 2.4)}
      <path d="M21.5 31h5L24 36.500z" fill="#f2a33a" />
    </>
  ),
};

export function PersonaFace({ persona, size = 40 }: { persona: Persona; size?: number }) {
  return (
    <span class={`persona-face ${persona.of ? 'is-rematch' : ''}`} style={{ '--face': persona.color, width: `${size}px`, height: `${size}px` } as Record<string, string>} aria-hidden="true">
      <svg viewBox="0 0 48 48">{FACES[persona.of ?? persona.id]}</svg>
    </span>
  );
}
