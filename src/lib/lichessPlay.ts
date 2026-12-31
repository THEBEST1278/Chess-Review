/** Talking to the Lichess Board API (https://lichess.org/api#tag/Board): requests and live streams. */
import { SiteError } from './games';
import { LICHESS } from './lichess';
import { forgetLogin, lichessUser } from './lichessAuth';

type Form = Record<string, string | number | boolean>;

interface Options {
  method?: 'GET' | 'POST';
  form?: Form;
  signal?: AbortSignal;
}

async function request(path: string, { method = 'GET', form, signal }: Options): Promise<Response> {
  const user = lichessUser();
  if (!user) throw new SiteError('Log in with Lichess first.', 401);
  let res: Response;
  try {
    res = await fetch(LICHESS + path, {
      method,
      signal,
      headers: { Authorization: `Bearer ${user.token}` },
      body: form && new URLSearchParams(Object.entries(form).map(([k, v]) => [k, String(v)])),
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new SiteError("Couldn't reach Lichess. Check your connection.");
  }
  if (res.ok) return res;
  if (res.status === 401) {
    forgetLogin();
    throw new SiteError('Your Lichess login has ended. Log in again to keep playing.', 401);
  }
  if (res.status === 429) throw new SiteError('Lichess is limiting requests. Wait a minute and try again.', 429);
  throw new SiteError((await errorText(res)) ?? `Lichess returned an error (${res.status}).`, res.status);
}

/** Lichess explains most refusals: {"error": "..."}, or {"error": {"field": ["..."]}}. */
async function errorText(res: Response): Promise<string | null> {
  try {
    const { error } = (await res.json()) as { error?: unknown };
    if (typeof error === 'string') return error;
    const first = Object.values((error ?? {}) as Record<string, unknown>).flat()[0];
    return typeof first === 'string' ? first : null;
  } catch {
    return null;
  }
}

export const post = (path: string, form?: Form) => request(path, { method: 'POST', form });

export const getJson = async (path: string): Promise<unknown> => (await request(path, {})).json();

/** Cuts a stream of text into JSON lines. Blank lines only keep the connection alive. */
export function lineReader(onMessage: (msg: Record<string, unknown>) => void): (chunk: string) => void {
  let rest = '';
  return (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      let msg: unknown;
      try {
        msg = JSON.parse(line);
      } catch {
        continue;
      }
      if (msg && typeof msg === 'object') onMessage(msg as Record<string, unknown>);
    }
  };
}

/** Lichess sends something at least every 7 seconds; after this long the line is dead. */
const SILENCE_MS = 20_000;

/** Read a stream until the server closes it. Rejects if the connection breaks. */
export async function stream(path: string, onMessage: (msg: Record<string, unknown>) => void, opts: Options & { onOpen?: () => void }): Promise<void> {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  if (opts.signal?.aborted) stop();
  opts.signal?.addEventListener('abort', stop);
  let heard = Date.now();
  let keepsAlive = false;
  // A phone that slept can be left holding a line nobody is on.
  const watch = setInterval(() => keepsAlive && Date.now() - heard > SILENCE_MS && stop(), 2000);
  try {
    const res = await request(path, { ...opts, signal: ctl.signal });
    opts.onOpen?.();
    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    const read = lineReader(onMessage);
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return read('\n');
      heard = Date.now();
      const text = decoder.decode(value, { stream: true });
      if (!text.trim()) keepsAlive = true;
      read(text);
    }
  } catch (e) {
    if (e instanceof SiteError || opts.signal?.aborted) throw e;
    throw new SiteError('Lost the connection to Lichess.');
  } finally {
    clearInterval(watch);
    opts.signal?.removeEventListener('abort', stop);
  }
}

/**
 * Challenge somebody and wait for their answer. Aborting takes the challenge back.
 * `id` is also the id of the game, once accepted.
 */
export async function sendChallenge(name: string, form: Form, signal: AbortSignal): Promise<{ id: string; answer: 'accepted' | 'declined' | 'none' }> {
  let id = '';
  let done = '';
  const withdraw = () => id && !done && post(`/api/challenge/${id}/cancel`).catch(() => undefined);
  signal.addEventListener('abort', withdraw);
  await stream(
    `/api/challenge/${encodeURIComponent(name)}`,
    (msg) => {
      const c = (msg.challenge ?? msg) as { id?: unknown };
      if (typeof c.id === 'string') id = c.id;
      if (typeof msg.done === 'string') done = msg.done;
    },
    { method: 'POST', form: { ...form, keepAliveStream: true }, signal },
  );
  return { id, answer: id && done === 'accepted' ? 'accepted' : done === 'declined' ? 'declined' : 'none' };
}

const RETRY_MS = [500, 1000, 2000, 4000, 8000, 15_000];

/** Keep a stream open: reconnect until told to stop, or until there is no point in trying again. */
export async function keepStream(
  path: string,
  onMessage: (msg: Record<string, unknown>) => void,
  opts: { signal: AbortSignal; onLine: (up: boolean) => void; finished?: () => boolean; onError: (e: SiteError) => void },
): Promise<void> {
  for (let tries = 0; !opts.signal.aborted; tries++) {
    let opened = Infinity;
    try {
      await stream(path, onMessage, {
        signal: opts.signal,
        onOpen: () => {
          opened = Date.now();
          opts.onLine(true);
        },
      });
    } catch (e) {
      const status = e instanceof SiteError ? e.status : undefined;
      if (opts.signal.aborted) return;
      if (status && status < 500 && status !== 429) return opts.onError(e as SiteError);
      if (status === 429) tries = RETRY_MS.length;
    }
    if (opts.signal.aborted || opts.finished?.()) return;
    opts.onLine(false);
    // A line that was cut right away (Lichess allows one lobby at a time) is no reason to hurry back.
    if (Date.now() - opened > 10_000) tries = 0;
    await new Promise((r) => setTimeout(r, RETRY_MS[Math.min(tries, RETRY_MS.length - 1)]));
  }
}
