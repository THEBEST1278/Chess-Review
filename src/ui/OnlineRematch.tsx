import { useEffect, useRef, useState } from 'preact/hooks';
import { lichessUser } from '../lib/lichessAuth';
import { keepStream, post, sendChallenge } from '../lib/lichessPlay';
import { EMPTY_LOBBY, onLobbyMessage, type Challenge, type OnlineGame } from '../lib/online';
import type { Color } from '../lib/types';

/** Ask for another game after this one, or answer when the other player asks first. */
export function OnlineRematch({ game, you, onStart }: { game: OnlineGame; you: Color; onStart: (id: string) => void }) {
  const rival = game.players[you === 'w' ? 'b' : 'w'];
  const [asking, setAsking] = useState<AbortController | null>(null);
  const [offer, setOffer] = useState<Challenge | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const asked = useRef<AbortController | null>(null);
  asked.current = asking;

  // Lichess announces the other player's rematch as a challenge.
  useEffect(() => {
    const ctl = new AbortController();
    let lobby = EMPTY_LOBBY;
    keepStream(
      '/api/stream/event',
      (msg) => {
        lobby = onLobbyMessage(lobby, msg, lichessUser()?.id ?? '');
        setOffer(lobby.challenges.find((c) => c.from.id === rival.id && c.playable) ?? null);
      },
      { signal: ctl.signal, onLine: (up) => up && (lobby = EMPTY_LOBBY), onError: () => undefined },
    );
    return () => {
      ctl.abort();
      asked.current?.abort();
    };
  }, []);

  const ask = async () => {
    const ctl = new AbortController();
    setNote(null);
    setAsking(ctl);
    try {
      const { id, answer } = await sendChallenge(
        rival.name,
        {
          rated: game.rated,
          variant: game.variant,
          color: you === 'w' ? 'black' : 'white', // colors swap
          ...(game.clock && { 'clock.limit': game.clock.initial / 1000, 'clock.increment': game.clock.increment / 1000 }),
        },
        ctl.signal,
      );
      if (ctl.signal.aborted) return;
      if (answer === 'accepted') return onStart(id);
      setNote(answer === 'declined' ? `${rival.name} said no to a rematch.` : `${rival.name} didn’t answer.`);
    } catch (e) {
      if (ctl.signal.aborted) return;
      setNote((e as Error).message);
    }
    setAsking(null);
  };
  const cancel = () => {
    asking?.abort();
    setAsking(null);
  };

  const accept = async (c: Challenge) => {
    cancel();
    setNote(null);
    try {
      await post(`/api/challenge/${c.id}/accept`);
      onStart(c.id);
    } catch (e) {
      setNote((e as Error).message);
    }
  };
  const decline = (c: Challenge) => {
    setOffer(null);
    post(`/api/challenge/${c.id}/decline`).catch(() => undefined);
  };

  return (
    <div class="play-actions rematch">
      {offer ? (
        <>
          <strong class="rematch-text">
            {rival.name} wants a rematch! <span class="muted">{`${offer.time} · ${offer.rated ? 'rated' : 'casual'}`}</span>
          </strong>
          <button class="btn btn-primary" onClick={() => accept(offer)}>
            Accept
          </button>
          <button class="btn" onClick={() => decline(offer)}>
            Decline
          </button>
        </>
      ) : asking ? (
        <>
          <span class="muted rematch-text">Waiting for {rival.name}…</span>
          <button class="btn" onClick={cancel}>
            Cancel
          </button>
        </>
      ) : (
        <button class="btn btn-primary" onClick={ask}>
          Rematch
        </button>
      )}
      {note && (
        <span class="muted rematch-text" role="status">
          {note}
        </span>
      )}
    </div>
  );
}
