/** Every game played in Ply, and how you do against each opponent. */
import { useState } from 'preact/hooks';
import { personaById } from '../config/personas';
import { fullMoves, pairRecord, recordOf, rivalKey, type PastGame } from '../lib/history';
import { describeFriendResult, describeResult } from '../lib/play';
import { friendSource, playedSource } from './gameSource';
import { loadPast } from './pastGames';
import { PersonaFace } from './PersonaFace';
import type { GameSource } from './Review';

const PAGE = 30;
/** Stays picked while you look at a review and come back. */
let rivalPick = '';

const nameOf = (g: PastGame): string => (g.bot ? (personaById(g.bot.persona)?.name ?? `Stockfish · Level ${g.bot.level}`) : `${g.names!.w} vs ${g.names!.b}`);

function sourceOf(g: PastGame): GameSource {
  const game = { moves: g.moves.split(' '), result: g.result, startedAt: g.at };
  return g.bot ? playedSource({ ...game, ...g.bot }) : friendSource({ ...game, names: g.names! });
}

function PastCard({ game: g, onOpen }: { game: PastGame; onOpen: () => void }) {
  const { bot, result } = g;
  const persona = personaById(bot?.persona);
  const outcome = !result || !bot ? null : result.winner === null ? 'draw' : result.winner === bot.color ? 'win' : 'loss';
  const pill = !result ? 'Unfinished' : outcome === 'win' ? 'Won' : outcome === 'loss' ? 'Lost' : result.winner === null ? 'Draw' : result.result.replace('-', '–');
  const how = result && (bot ? describeResult(result, bot.color, persona?.name) : describeFriendResult(result, g.names!));
  return (
    <button type="button" class={`game ${outcome ? `outcome-${outcome}` : ''}`} onClick={onOpen}>
      <span class="game-strip" aria-hidden="true" />
      <span class="game-top">
        {persona ? <PersonaFace persona={persona} size={26} /> : bot && <span class={`piece-dot piece-dot-${bot.color}`} />}
        {bot && <span class="game-vs">vs</span>}
        <span class="game-opp">{nameOf(g)}</span>
        <span class={`pill pill-${outcome ?? 'draw'}`}>{pill}</span>
      </span>
      <span class="game-meta">
        {how && <span>{how}</span>}
        <span>
          {fullMoves(g)} move{fullMoves(g) === 1 ? '' : 's'}
        </span>
        {!!g.minutes && <span>{g.minutes} min</span>}
        {(bot?.tookBack || bot?.hinted) && <span>with {[bot.tookBack && 'take-backs', bot.hinted && 'hints'].filter(Boolean).join(' and ')}</span>}
        <span>{new Date(g.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
      </span>
    </button>
  );
}

function Score({ games }: { games: PastGame[] }) {
  const { won, drawn, lost } = recordOf(games);
  if (games[0]?.names) {
    const { wins, drawn } = pairRecord(games);
    return <>{[...wins.map(([name, n]) => `${name} won ${n}`), `${drawn} drawn`].join(' · ')}</>;
  }
  return (
    <>
      <span class="past-won">{won} won</span> · {drawn} drawn · <span class="past-lost">{lost} lost</span>
    </>
  );
}

export function PlyGames({ onOpen, onPlay }: { onOpen: (s: GameSource) => void; onPlay: () => void }) {
  const [games] = useState(loadPast);
  const [picked, setPicked] = useState(rivalPick);
  const [shown, setShown] = useState(PAGE);

  if (!games.length) {
    return (
      <div class="past-empty">
        <p class="muted">Every game you finish against Stockfish, a character or a friend is kept here, ready to review.</p>
        <button type="button" class="btn btn-primary" onClick={onPlay}>
          Play a game
        </button>
      </div>
    );
  }

  const rivals = new Map<string, PastGame[]>();
  for (const g of games) rivals.set(rivalKey(g), [...(rivals.get(rivalKey(g)) ?? []), g]);
  const rival = rivals.has(picked) ? picked : '';
  const list = rival ? rivals.get(rival)! : games;
  const againstBot = rival ? list : games.filter((g) => g.bot);
  return (
    <section class="past">
      <div class="past-head">
        <select
          class="select"
          aria-label="Opponent"
          value={rival}
          onChange={(e) => {
            rivalPick = (e.target as HTMLSelectElement).value;
            setPicked(rivalPick);
            setShown(PAGE);
          }}
        >
          <option value="">Everyone ({games.length})</option>
          {[...rivals].map(([key, of]) => (
            <option key={key} value={key}>
              {nameOf(of[0])} ({of.length})
            </option>
          ))}
        </select>
        {againstBot.length > 0 && (
          <span class="past-score">
            <Score games={againstBot} />
          </span>
        )}
      </div>
      <div class="games">
        {list.slice(0, shown).map((g) => (
          <PastCard
            key={g.id}
            game={g}
            onOpen={() => {
              let source: GameSource;
              try {
                source = sourceOf(g);
              } catch {
                return; // moves that make no game, from a tampered backup
              }
              onOpen(source);
            }}
          />
        ))}
      </div>
      {list.length > shown && (
        <button type="button" class="btn load-older" onClick={() => setShown(shown + PAGE)}>
          Show more
        </button>
      )}
    </section>
  );
}
