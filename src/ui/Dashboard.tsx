/** The first screen: what you were doing, who to play next, and what to practice. */
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { PERSONAS, personaById, REMATCHES, type Persona } from '../config/personas';
import { variantOf } from '../lib/custom';
import { allLines, isDue } from '../lib/drill';
import { toPractice } from '../lib/mistakes';
import { beatenOf, nextRival } from '../lib/ladder';
import { average, tally } from '../lib/stats';
import { load, save } from '../lib/storage';
import { GameCard, type HomeTab, type ListState } from './Home';
import { PersonaFace } from './PersonaFace';
import { loadMinutes } from './clock';
import { DailyCard } from './daily';
import { loadTrophies } from './Play';
import type { PlayHubProps, PlayMode } from './PlayHub';
import { pickColor, type ColorChoice } from './PlaySetup';
import type { SiteGame } from '../lib/games';
import { loadCards, loadMistakes, loadOwnLines, loadRush, loadStats, savedProgress } from './train/progress';
import type { TrainSession } from './train/Train';

interface Props {
  list: ListState;
  hub: PlayHubProps;
  onTab: (t: HomeTab) => void;
  onTrain: (s: TrainSession) => void;
  onOpenGame: (g: SiteGame) => void;
  onApp: () => void;
  appLabel: string;
}

const RECENT = 4;
const STAT_GAMES = 20;

export function greeting(hour: number): string {
  return hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

const ICONS = {
  puzzle: 'M9.5 5.500a2.2 2.2 0 1 1 4.3 0H18v4.300a2.2 2.2 0 1 1 0 4.300V18.500H5.500v-4.400a2.2 2.2 0 1 0 0-4.300V5.500z',
  rush: 'M13 3 5.5 13.500h5.500L10 21l8-11h-5.500z',
  mistakes: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.500M4.5 4.500v3.500H8M12 8v4.500l3 1.8',
  openings: 'M12 6.500C10 5 7.5 4.5 4.5 4.500v13.500c3 0 5.5.5 7.5 2 2-1.5 4.5-2 7.5-2V4.500c-3 0-5.5.5-7.5 2zM12 6.500V20',
  friend: 'M8.5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 11a2.6 2.6 0 1 0 0-5.200M17 14c2.4.3 4 2.2 4 5',
  online: 'M12 3.500a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17',
  variants: 'M12 3.500l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2 5.5-2zM18.5 16v4M16.5 18h4',
};

function Tile({ icon, hue, title, sub, onClick }: { icon: keyof typeof ICONS; hue: string; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" class="tile" style={{ '--hue': hue } as Record<string, string>} onClick={onClick}>
      <span class="tile-icon">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={ICONS[icon]} />
        </svg>
      </span>
      <span class="tile-text">
        <strong>{title}</strong>
        <span>{sub}</span>
      </span>
    </button>
  );
}

function Section({ title, more, onMore, class: cls = '', children }: { title: string; more?: string; onMore?: () => void; class?: string; children: ComponentChildren }) {
  return (
    <section class={`dash-section ${cls}`}>
      <header>
        <h2>{title}</h2>
        {more && (
          <button type="button" class="dash-more" onClick={onMore}>
            {more}
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

export function Dashboard({ list, hub, onTab, onTrain, onOpenGame, onApp, appLabel }: Props) {
  const [now] = useState(() => Date.now());
  const [trophies] = useState(loadTrophies);
  const [progress] = useState(savedProgress);
  const [rush] = useState(loadRush);
  const [mistakes] = useState(() => toPractice(loadMistakes(), null, now).length);
  const [due] = useState(() => {
    const cards = loadCards();
    return allLines(loadOwnLines()).filter((l) => isDue(cards[l.key], now)).length;
  });
  const [stats] = useState(loadStats);
  const [minutes] = useState(loadMinutes);

  const play = (mode: PlayMode) => {
    hub.onMode(mode);
    onTab('play');
  };
  const train = (mode: string) => {
    save('trainMode', mode);
    onTab('train');
  };

  const saved = hub.savedGame;
  const rival = saved ? personaById(saved.persona) : nextRival(trophies);
  const round = rival?.of ? REMATCHES : PERSONAS;
  const beaten = beatenOf(trophies, round);
  const start = (p: Persona) => {
    save('playPersona', p.id);
    save('playByLevel', false);
    hub.onPlay(pickColor(load<ColorChoice>('playColor', 'w')), load('playLevel', 3), p.id, minutes);
  };
  const others = [
    { game: hub.savedVariantGame, resume: hub.onResumeVariant, name: () => `${variantOf(hub.savedVariantGame!)?.name ?? 'Variant'} vs Stockfish` },
    { game: hub.savedFriendGame, resume: hub.onResumeFriend, name: () => `${hub.savedFriendGame!.white} vs ${hub.savedFriendGame!.black}` },
    { game: hub.savedVariantFriendGame, resume: hub.onResumeVariantFriend, name: () => `${variantOf(hub.savedVariantFriendGame!)?.name ?? 'Variant'}: ${hub.savedVariantFriendGame!.white} vs ${hub.savedVariantFriendGame!.black}` },
  ].filter((x) => x.game);
  const movesOf = (n: number) => plural(Math.ceil(n / 2), 'move');

  // Your latest games in Stats, whoever has the most there.
  const count = new Map<string, number>();
  for (const s of stats) count.set(s.player, (count.get(s.player) ?? 0) + 1);
  const player = [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
  const mine = stats.filter((s) => s.player === player).slice(-STAT_GAMES);
  const score = tally(mine);

  return (
    <div class="dash">
      <header class="dash-hello">
        <h1>{greeting(new Date(now).getHours())}</h1>
        <p class="muted">{saved ? 'Your game is waiting for you.' : due > 0 ? `${plural(due, 'opening line')} to review today.` : mistakes > 0 ? `${plural(mistakes, 'mistake')} of yours to turn into wins.` : 'What are we playing today?'}</p>
      </header>

      <section class="rival" style={{ '--hue': rival?.color ?? 'var(--accent)' } as Record<string, string>}>
        <div class="rival-text">
          <span class="rival-kicker">{saved ? 'Your game' : beaten === round.length ? 'You beat them all' : rival?.of ? 'Rematch' : beaten ? 'Next opponent' : 'Your first opponent'}{!saved && minutes > 0 && ` · ${minutes} min`}</span>
          <h2>{rival?.name ?? `Stockfish, level ${saved!.level}`}</h2>
          <p>{saved ? `${movesOf(saved.moves.length)} played · you are ${saved.color === 'w' ? 'White' : 'Black'}` : rival!.blurb}</p>
        </div>
        {rival ? <PersonaFace persona={rival} size={148} /> : <img class="rival-piece" src="pieces/cburnett/wN.svg" alt="" width="148" height="148" />}
        <div class="rival-buttons">
          <button type="button" class="btn btn-primary btn-lg" onClick={() => (saved ? hub.onResume() : start(rival!))}>
            {saved ? 'Continue' : `Play ${rival!.name}`}
          </button>
          <button type="button" class="btn rival-other" onClick={() => play('stockfish')}>
            {saved ? 'New game' : load('playAnyone', false) ? 'All opponents' : 'See the path'}
          </button>
        </div>
        <div class="rival-row" role="img" aria-label={`${beaten} of ${round.length} ${rival?.of ? 'rematches won' : 'characters beaten'}`}>
          {round.map((p) => (
            <span key={p.id} class={`rival-dot ${trophies[p.id]?.wins ? (trophies[p.id].clean ? 'won clean' : 'won') : ''}`} />
          ))}
          <span class="rival-count">
            {beaten} of {round.length} {rival?.of ? 'rematches won' : 'beaten'}
          </span>
        </div>
      </section>

      {others.map(({ game, resume, name }) => (
        <button key={name()} type="button" class="dash-resume" onClick={resume}>
          <span>
            <strong>{name()}</strong>
            <span class="muted">{movesOf(game!.moves.length)} played</span>
          </span>
          <span class="dash-go">Continue</span>
        </button>
      ))}

      <DailyCard onPuzzles={() => (progress ? onTrain({ kind: 'puzzles', theme: 'mixed' }) : train('puzzles'))} onGame={() => play('stockfish')} />

      <Section title="Train" class="dash-train">
        <div class="tiles">
          <Tile icon="puzzle" hue="#5aa9ff" title="Puzzles" sub={progress ? `Rating ${progress.rating}` : 'Find your level'} onClick={() => (progress ? onTrain({ kind: 'puzzles', theme: 'mixed' }) : train('puzzles'))} />
          <Tile icon="rush" hue="#ff9d4d" title="Puzzle rush" sub={rush.best ? `Best ${rush.best}` : '3 minutes, 3 misses'} onClick={() => (progress ? onTrain({ kind: 'rush' }) : train('puzzles'))} />
          <Tile icon="mistakes" hue="#f2718d" title="Your mistakes" sub={mistakes ? `${mistakes} to practice` : 'From your games'} onClick={() => train('mistakes')} />
          <Tile icon="openings" hue="#5fcf9a" title="Openings" sub={due ? `${due} to review` : 'Learn new lines'} onClick={() => train('openings')} />
        </div>
      </Section>

      <Section title="More ways to play" class="dash-play">
        <div class="tiles tiles-three">
          <Tile icon="friend" hue="#e2b55a" title="A friend" sub="On one device" onClick={() => play('friend')} />
          <Tile icon="online" hue="#6fc7d9" title="Online" sub="On Lichess" onClick={() => play('online')} />
          <Tile icon="variants" hue="#b48bff" title="Variants" sub="Frogs, fog…" onClick={() => play('variants')} />
        </div>
      </Section>

      <Section title="Recent games" more={list.games.length ? 'See all' : undefined} onMore={() => onTab('games')} class="dash-games">
        {list.games.length ? (
          <div class="games">
            {list.games.slice(0, RECENT).map((g) => (
              <GameCard key={g.url} game={g} username={list.username} onOpen={() => onOpenGame(g)} />
            ))}
          </div>
        ) : list.loading ? (
          <div class="games">
            {[1, 2].map((i) => (
              <div key={i} class="game skeleton" />
            ))}
          </div>
        ) : (
          <button type="button" class="dash-resume" onClick={() => onTab('games')}>
            <span>
              <strong>{list.error ? 'Your games didn’t load' : 'Review your own games'}</strong>
              <span class="muted">{list.error ? 'Check your internet, or try again in Games.' : 'Look yourself up on Chess.com or Lichess, or paste a game.'}</span>
            </span>
            <span class="dash-go">{list.error ? 'Open' : 'Start'}</span>
          </button>
        )}
      </Section>

      {mine.length > 0 && (
        <Section title="Your form" more="All stats" onMore={() => onTab('stats')} class="dash-form">
          <button type="button" class="form-card" onClick={() => onTab('stats')}>
            <span>
              <strong>{average(mine.map((s) => s.accuracy))?.toFixed(1)}</strong> accuracy
            </span>
            {score.played > 0 && (
              <span>
                <strong>{Math.round((score.win / score.played) * 100)}%</strong> won
              </span>
            )}
            <span>
              <strong>{mine.length}</strong> {mine.length === 1 ? 'game' : 'games'}
            </span>
          </button>
        </Section>
      )}

      <button type="button" class="dash-app" onClick={onApp}>
        {appLabel}
      </button>
    </div>
  );
}
