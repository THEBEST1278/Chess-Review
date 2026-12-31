/** Installing Ply as an app, and the copy that works without internet. */
import { useEffect, useState } from 'preact/hooks';

/** Chrome and Edge hand this out when the page can be installed. */
interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type Offline = 'unsupported' | 'saving' | 'ready' | 'failed';
interface State {
  offline: Offline;
  canPrompt: boolean;
  installed: boolean;
}

let prompt: InstallPrompt | null = null;
const listeners = new Set<(s: State) => void>();
const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
let state: State = { offline: 'unsupported', canPrompt: false, installed: false };
function set(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((l) => l(state));
}

export type Device = 'ios' | 'android' | 'mac-safari' | 'firefox' | 'computer';
export function deviceOf(agent: string, touchPoints: number): Device {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) return 'ios';
  if (/Android/.test(agent)) return 'android';
  if (/Firefox/.test(agent)) return 'firefox';
  return /Macintosh/.test(agent) && !/Chrome|Chromium|Edg/.test(agent) ? 'mac-safari' : 'computer';
}
export const device = (): Device => deviceOf(navigator.userAgent, navigator.maxTouchPoints);

export function initInstall(): void {
  set({ installed: standalone() });
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e as InstallPrompt;
    set({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => {
    prompt = null;
    set({ canPrompt: false, installed: true });
  });
  // An installed app's data shouldn't be cleared when the device runs low on space.
  if (state.installed) navigator.storage?.persist?.().catch(() => undefined);
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  set({ offline: navigator.serviceWorker.controller ? 'ready' : 'saving' });
  const start = () => setTimeout(register, 1500);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}

/** Save the copy, out of the way of whatever the page is loading. */
async function register(): Promise<void> {
  try {
    const found = await navigator.serviceWorker.register(new URL('sw.js', document.baseURI));
    if (found.active) return set({ offline: 'ready' });
    const worker = found.installing ?? found.waiting;
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'activated') set({ offline: 'ready' });
      else if (worker.state === 'redundant' && !found.active) set({ offline: 'failed' });
    });
  } catch {
    set({ offline: navigator.serviceWorker.controller ? 'ready' : 'failed' });
  }
}

export async function askToInstall(): Promise<void> {
  const asked = prompt;
  prompt = null; // works once
  set({ canPrompt: false });
  await asked?.prompt();
}

export function useInstall(): State {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}
