import { useEffect, useRef, useState } from 'preact/hooks';
import { getJson, post } from '../lib/lichessPlay';
import { chatHistory, type ChatLine, type OnlinePlayer } from '../lib/online';
import { load, save } from '../lib/storage';

/** Lichess's limit for one message. */
const MAX_LENGTH = 140;
/** After the game nothing is announced any more, so look for a last "good game" ourselves for a while. */
const POLL_MS = 5000;
const POLL_FOR_MS = 180_000;

interface Props {
  gameId: string;
  /** Messages announced since this page opened. */
  heard: ChatLine[];
  rival: OnlinePlayer;
  live: boolean;
  connected: boolean;
}

export function OnlineChat({ gameId, heard, rival, live, connected }: Props) {
  const path = `/api/board/game/${gameId}/chat`;
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(() => load('hideChat', false));
  const box = useRef<HTMLDivElement>(null);
  const alive = useRef(true);
  const used = useRef(0);

  /** Show Lichess's own list, so nothing is missing or there twice. False if it can't be had right now. */
  const refresh = async (): Promise<boolean> => {
    try {
      const all = chatHistory(await getJson(path));
      // (An answer that was overtaken by a newer one is shorter.)
      if (alive.current) setLines((now) => (all.length >= now.length ? all : now));
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    const fresh = heard.slice(used.current);
    used.current = heard.length;
    if (fresh.length && !hidden) refresh().then((ok) => !ok && alive.current && setLines((all) => [...all, ...fresh]));
  }, [heard]);

  useEffect(() => () => void (alive.current = false), []);
  // On opening, and after a gap in the connection.
  useEffect(() => {
    if (connected && !hidden) refresh();
  }, [connected, hidden]);
  useEffect(() => {
    if (live || hidden) return;
    const until = Date.now() + POLL_FOR_MS;
    const timer = setInterval(() => {
      if (Date.now() > until) clearInterval(timer);
      else if (!document.hidden) refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [live, hidden]);

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines, hidden]);

  const send = async (e: Event) => {
    e.preventDefault();
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    try {
      await post(path, { room: 'player', text: message });
      setText('');
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const toggle = () => {
    setHidden(!hidden);
    save('hideChat', !hidden);
  };

  const isRival = (l: ChatLine) => [rival.id, rival.name.toLowerCase()].includes(l.from.toLowerCase());
  return (
    <div class="card chat">
      <div class="card-title">
        <span>Chat</span>
        <button type="button" class="chat-hide" onClick={toggle}>
          {hidden ? 'Show' : 'Hide'}
        </button>
      </div>
      {!hidden && (
        <>
          <div class="chat-lines" ref={box} role="log" aria-label="Chat messages">
            {lines.map((l, i) =>
              l.from.toLowerCase() === 'lichess' ? (
                <p key={i} class="muted">
                  {l.text}
                </p>
              ) : (
                <p key={i} class={isRival(l) ? '' : 'mine'}>
                  <strong>{isRival(l) ? rival.name : 'You'}</strong>
                  {l.text}
                </p>
              ),
            )}
            {!lines.length && <p class="muted">Say hi to {rival.name}!</p>}
          </div>
          <form class="chat-form" onSubmit={send}>
            <input value={text} maxLength={MAX_LENGTH} placeholder="Message" aria-label={`Message to ${rival.name}`} autocomplete="off" enterkeyhint="send" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
            <button class="btn" type="submit" disabled={!text.trim() || sending}>
              Send
            </button>
          </form>
          {error && (
            <p class="error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </div>
  );
}
