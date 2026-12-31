/**
 * Pieces are recordings of wood on wood (public/sounds, from Kenney's CC0 "Impact Sounds", brightened
 * and trimmed). The rest is made on the spot with Web Audio.
 */
import type { BoardSound } from '../lib/boardSound';
import { getBoardPrefs } from './boardPrefs';

export type Sound = BoardSound | 'thud' | 'good' | 'bad' | 'tick' | 'over';

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let noise: AudioBuffer | null = null;

/** Browsers only allow sound after a tap or key press. */
function wake() {
  try {
    if (!recordings.size && ctx) unpack();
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
      unpack();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => undefined);
  } catch {
    // No sound in this browser, then.
  }
}
export function initSounds(): void {
  if (getBoardPrefs().sounds) fetchRecordings();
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

const TAPS = ['tap1', 'tap2', 'tap3', 'tap4'] as const;
type Recording = (typeof TAPS)[number] | 'ring' | 'thud';
const recordings = new Map<Recording, AudioBuffer>();
let files: Promise<[Recording, ArrayBuffer][]> | null = null;

/** Fetched ahead of time, and unpacked once the browser allows sound. */
function fetchRecordings() {
  const get = async (name: Recording): Promise<[Recording, ArrayBuffer]> => {
    const res = await fetch(new URL(`sounds/${name}.wav`, document.baseURI));
    if (!res.ok) throw new Error(`No ${name}.wav`);
    return [name, await res.arrayBuffer()];
  };
  files = Promise.all(([...TAPS, 'ring', 'thud'] as const).map(get));
  files.catch(() => (files = null)); // tried again at the next tap
}
function unpack() {
  if (!files) fetchRecordings();
  const here = ctx!;
  files!
    .then((all) => Promise.all(all.map(async ([name, data]) => recordings.set(name, await here.decodeAudioData(data.slice(0))))))
    .catch(() => undefined);
}

function recorded(name: Recording, at: number, loud = 1, speed = 1) {
  const buffer = recordings.get(name);
  if (!buffer) return;
  const source = ctx!.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = speed;
  const gain = ctx!.createGain();
  gain.gain.value = loud;
  source.connect(gain).connect(out!);
  source.start(at);
}

let lastTap = 0;
/** A piece put down on the board: never the same recording twice in a row, and never quite the same. */
function tap(at: number, loud = 1, speed = 1) {
  lastTap = (lastTap + 1 + Math.floor(Math.random() * (TAPS.length - 1))) % TAPS.length;
  recorded(TAPS[lastTap], at, loud * (0.92 + Math.random() * 0.12), speed * (0.97 + Math.random() * 0.06));
}

const SOUNDS: Record<Sound, (at: number) => void> = {
  move: (at) => tap(at, 0.8),
  capture: (at) => {
    tap(at, 0.9, 1.2);
    tap(at + 0.045, 1.05, 0.88);
  },
  check: (at) => {
    tap(at, 0.85);
    recorded('ring', at + 0.07, 0.9, 1.15);
  },
  mate: (at) => {
    tap(at, 1.05);
    for (const [i, f] of [392, 466, 587].entries()) tone(at + 0.04 + i * 0.07, f, f, 0.6, 0.15, 'triangle');
  },
  thud: (at) => {
    recorded('thud', at, 1.2);
    tap(at, 0.5, 0.75);
    tap(at + 0.13, 0.3, 0.85);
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
