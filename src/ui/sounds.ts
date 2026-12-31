/** Every sound is made on the spot with Web Audio: nothing to download, nothing to license. */
import type { BoardSound } from '../lib/boardSound';
import { getBoardPrefs } from './boardPrefs';

export type Sound = BoardSound | 'thud' | 'good' | 'bad' | 'tick' | 'over';

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let noise: AudioBuffer | null = null;

/** Browsers only allow sound after a tap or key press. */
function wake() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      const volume = ctx.createGain();
      volume.gain.value = 0.55;
      // Keeps sounds that overlap from crackling.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      volume.connect(limiter).connect(ctx.destination);
      out = volume;
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => undefined);
  } catch {
    // No sound in this browser, then.
  }
}
export function initSounds(): void {
  for (const type of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(type, wake, { capture: true, passive: true });
}

/** Quick rise, then a fade. */
function fade(at: number, loud: number, length: number): GainNode {
  const gain = ctx!.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(loud, at + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(out!);
  return gain;
}

function tone(at: number, from: number, to: number, length: number, loud: number, type: OscillatorType = 'sine') {
  const osc = ctx!.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  osc.connect(fade(at, loud, length));
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function hiss(at: number, pitch: number, length: number, loud: number, type: BiquadFilterType = 'bandpass') {
  const source = ctx!.createBufferSource();
  source.buffer = noise;
  const filter = ctx!.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = pitch;
  source.connect(filter).connect(fade(at, loud, length));
  source.start(at, Math.random() * 0.4);
  source.stop(at + length + 0.02);
}

/** A wooden piece put down on a wooden board. */
function knock(at: number, loud = 1, pitch = 1) {
  hiss(at, 1900 * pitch, 0.045, 0.9 * loud);
  tone(at, 260 * pitch, 130 * pitch, 0.09, 0.55 * loud);
  tone(at, 720 * pitch, 520 * pitch, 0.04, 0.16 * loud, 'triangle');
}

const SOUNDS: Record<Sound, (at: number) => void> = {
  move: (at) => knock(at),
  capture: (at) => {
    knock(at, 1.1, 1.35);
    knock(at + 0.055, 1.2, 0.85);
  },
  check: (at) => {
    knock(at);
    tone(at + 0.03, 784, 780, 0.2, 0.2, 'triangle');
    tone(at + 0.11, 1047, 1040, 0.28, 0.2, 'triangle');
  },
  mate: (at) => {
    knock(at, 1.2);
    for (const [i, f] of [392, 466, 587].entries()) tone(at + 0.04 + i * 0.07, f, f, 0.6, 0.15, 'triangle');
  },
  thud: (at) => {
    tone(at, 130, 42, 0.38, 1);
    hiss(at, 420, 0.16, 0.9, 'lowpass');
    knock(at + 0.13, 0.35, 0.8);
  },
  boom: (at) => {
    tone(at, 110, 30, 0.6, 1);
    hiss(at, 700, 0.7, 0.9, 'lowpass');
  },
  good: (at) => {
    tone(at, 659, 659, 0.16, 0.2, 'triangle');
    tone(at + 0.08, 988, 988, 0.26, 0.2, 'triangle');
  },
  bad: (at) => {
    tone(at, 233, 196, 0.16, 0.26, 'triangle');
    tone(at + 0.11, 175, 147, 0.26, 0.26, 'triangle');
  },
  tick: (at) => hiss(at, 3200, 0.025, 0.4),
  over: (at) => {
    for (const [i, f] of [523, 659, 784, 1047].entries()) tone(at + i * 0.09, f, f, 0.4, 0.17, 'triangle');
  },
};

/** Play a sound, `delay` ms from now. Returns a way to call off one that hasn't started. */
export function play(sound: Sound, delay = 0): () => void {
  const now = () => {
    if (getBoardPrefs().sounds && ctx?.state === 'running') SOUNDS[sound](ctx.currentTime + 0.002);
  };
  if (!delay) {
    now();
    return () => undefined;
  }
  const timer = setTimeout(now, delay);
  return () => clearTimeout(timer);
}
