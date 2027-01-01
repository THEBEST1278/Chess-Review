import { useEffect, useRef, useState } from 'preact/hooks';
import { ANALYSIS_PRESETS, type AnalysisPreset } from '../config/classification';
import { LITE_ENGINE, loadEngineFlavors, type EngineFlavor } from '../engine/pool';
import { isValidUsername, normalizeUsername, SiteError } from '../lib/games';
import { isLoginReturn, lichessUser } from '../lib/lichessAuth';
import { CUSTOM_ID } from '../lib/custom';
import { gameFingerprint, parseGame } from '../lib/pgn';
import { secretQueenStart } from '../lib/variantRules';
import { variantById } from '../config/variants';
import { SITES, siteOfUrl, type SiteId } from '../lib/sites';
import { load, save } from '../lib/storage';
import { AppPanel, Credits, justRestored } from './AppPanel';
import { BadgeButton } from './Badges';
import { BoardSettings, OPEN_SETTINGS_EVENT, SettingsButton } from './BoardSettings';
import { useInstall } from './install';
import { Friend, isVariantGame, saveFriendGame, unfinishedFriendGame, type FriendGame } from './Friend';
import { clearLive, liveGameId, useLiveGame } from './liveGame';
import { sourceFromSite } from './gameSource';
import { MuteButton } from './MuteButton';
import { newClock } from '../lib/clock';
import { loadMinutes } from './clock';
import { DailyToast } from './daily';
import { Nav } from './Nav';
import { keepBeforeFriend, keepBeforePlay } from './pastGames';
import { pickColor, type ColorChoice } from './PlaySetup';
import { Home, HOME_TABS, type Filters, type HomeTab, type ListState } from './Home';
import { isUnfinished, Play, SAVED_GAME_KEY, SAVED_VARIANT_KEY, type SavedGame } from './Play';
import { Online } from './Online';
import type { PlayMode } from './PlayHub';
import { Review, type GameSource } from './Review';
import { savedSession, saveSession, Train, type TrainSession } from './train/Train';

/** The saved game against the engine, if it is still in progress. */
function unfinishedGame(key: string): SavedGame | null {
  const g = load<SavedGame | null>(key, null);
  return isUnfinished(g) ? g : null;
}

/** The game a '#play' or '#variant' address should resume. */
const gameForHash = () =>
  location.hash === '#play' ? unfinishedGame(SAVED_GAME_KEY) : location.hash === '#variant' ? unfinishedGame(SAVED_VARIANT_KEY) : null;

/** Against a character, with the color picked last. */
const newGame = (persona: string): SavedGame => ({ color: pickColor(load<ColorChoice>('playColor', 'w')), level: load('playLevel', 3), persona, clock: newClock(loadMinutes()), moves: [], resigned: false, startedAt: Date.now() });

/** A finished game from the start, with the same settings. */
const again = (g: SavedGame): SavedGame => ({
  variant: g.variant,
  custom: g.custom,
  startFen: variantById(g.variant)?.secretQueen ? secretQueenStart(Math.random) : g.startFen,
  color: load<ColorChoice>('playColor', g.color) === 'random' ? pickColor('random') : g.color,
  level: g.level,
  persona: g.persona,
  clock: newClock(g.clock?.minutes ?? 0),
  moves: [],
  resigned: false,
  startedAt: Date.now(),
});

const TAB_KEY = 'ply-tab';
function lastTab(): HomeTab {
  try {
    return HOME_TABS.find((t) => t === sessionStorage.getItem(TAB_KEY)) ?? 'home';
  } catch {
    return 'home';
  }
}

const EMPTY_LIST: ListState = { username: '', games: [], variants: 0, since: '', next: null, loading: false, error: null };

function sourceFromPgn(pgn: string, rememberedUsers: string[]): GameSource {
  const game = parseGame(pgn);
  const h = game.headers;
  const white = h.White && h.White !== '?' ? h.White : 'White';
  const black = h.Black && h.Black !== '?' ? h.Black : 'Black';
  const isUser = (name: string) => rememberedUsers.includes(name.toLowerCase());
  // Chess.com puts the game's address in Link, Lichess in Site.
  const url = [h.Link, h.Site].find((l) => siteOfUrl(l));
  return {
    id: url || gameFingerprint(game),
    url,
    pgn,
    white: { name: white, rating: Number(h.WhiteElo) || undefined },
    black: { name: black, rating: Number(h.BlackElo) || undefined },
    userColor: isUser(black) ? 'b' : isUser(white) ? 'w' : undefined,
    subtitle: [h.Event && h.Event !== '?' ? h.Event : '', h.Date && !h.Date.includes('?') ? h.Date : ''].filter(Boolean).join(' · ') || 'Pasted PGN',
  };
}

export function App() {
  const [list, setList] = useState<ListState>(EMPTY_LIST);
  const [filters, setFilters] = useState<Filters>({ time: 'all', result: 'all' });
  const [tab, setTab] = useState<HomeTab>(() => (isLoginReturn() || /^#(play|friend|variant|playground|online)$/.test(location.hash) ? 'play' : location.hash === '#train' ? 'train' : lastTab()));
  // A refresh stays on the same tab.
  useEffect(() => {
    try {
      sessionStorage.setItem(TAB_KEY, tab);
    } catch {
      /* then it starts at Home */
    }
  }, [tab]);
  const showTab = (t: HomeTab) => {
    setTab(t);
    window.scrollTo(0, 0);
  };
  const [playMode, setPlayMode] = useState<PlayMode>(() => (isLoginReturn() || location.hash === '#online' ? 'online' : location.hash === '#friend' ? 'friend' : /^#(variant|playground)$/.test(location.hash) ? 'variants' : 'stockfish'));
  const [source, setSource] = useState<GameSource | null>(null);
  const [play, setPlay] = useState<SavedGame | null>(gameForHash);
  const [friend, setFriend] = useState<FriendGame | null>(() => (location.hash === '#friend' ? unfinishedFriendGame() : location.hash === '#playground' ? unfinishedFriendGame(true) : null));
  const [online, setOnline] = useState<string | null>(() => (location.hash === '#online' && lichessUser() ? liveGameId() : null));
  const [train, setTrain] = useState<TrainSession | null>(() => (location.hash === '#train' ? savedSession() : null));
  const live = useLiveGame();
  const [preset, setPreset] = useState<AnalysisPreset>(() => {
    const p = load<string>('preset', 'standard');
    return p in ANALYSIS_PRESETS ? (p as AnalysisPreset) : 'standard';
  });
  const [flavors, setFlavors] = useState<EngineFlavor[]>([LITE_ENGINE]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [appOpen, setAppOpen] = useState(false);
  const [restored, setRestored] = useState(justRestored);
  const { installed } = useInstall();
  const atHome = !online && !train && !source && !play && !friend;
  useEffect(() => {
    const open = () => setSettingsOpen(true);
    window.addEventListener(OPEN_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_SETTINGS_EVENT, open);
  }, []);
  const [flavorId, setFlavorId] = useState<string>(() => load('engine', LITE_ENGINE.id));
  const [siteId, setSiteId] = useState<SiteId>(() => (load<string>('site', 'chesscom') === 'lichess' ? 'lichess' : 'chesscom'));
  const site = SITES[siteId];
  const abort = useRef<AbortController | null>(null);
  const sourceRef = useRef(source);
  sourceRef.current = source;
  const listRef = useRef(list);
  listRef.current = list;

  const flavor = flavors.find((f) => f.id === flavorId) ?? flavors[0];

  useEffect(() => {
    loadEngineFlavors().then(setFlavors);
  }, []);

  // The back button leaves a review or a game. A refresh during a game resumes it.
  useEffect(() => {
    const onPop = () => {
      if (location.hash !== '#review') setSource(null);
      // Practice from a review was refreshed: the review is gone, so this is home.
      else if (!sourceRef.current) history.replaceState(null, '', location.pathname + location.search);
      if (!/^#(play|variant)$/.test(location.hash)) setPlay(null);
      if (!/^#(friend|playground)$/.test(location.hash)) setFriend(null);
      if (location.hash !== '#online') setOnline(null);
      if (location.hash !== '#train') setTrain(null);
    };
    window.addEventListener('popstate', onPop);
    const stale = location.hash === '#review' || (/^#(play|variant)$/.test(location.hash) && !play) || (/^#(friend|playground)$/.test(location.hash) && !friend) || (location.hash === '#online' && !online) || (location.hash === '#train' && !train);
    if (stale) history.replaceState(null, '', location.pathname + location.search);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  /** Load older games until at least one normal game shows up (or three pages had none). */
  const loadMore = async (state: ListState, signal: AbortSignal) => {
    let s = state;
    for (let tries = 0; s.next && tries < 3 && s.games.length === state.games.length; tries++) {
      const page = await s.next.load(signal);
      s = { ...s, games: [...s.games, ...page.games], variants: s.variants + page.variants, since: page.since || s.since, next: page.next };
    }
    return s;
  };

  const messageOf = (e: unknown) => (e instanceof SiteError ? e.message : `Something went wrong: ${(e as Error).message}`);

  const search = async (raw: string, from = site) => {
    abort.current?.abort();
    const username = normalizeUsername(raw);
    if (!isValidUsername(username)) {
      setList({ ...EMPTY_LIST, error: `That does not look like a ${from.name} username.` });
      return;
    }
    const ctl = (abort.current = new AbortController());
    save(from.userKey, username);
    setFilters({ time: 'all', result: 'all' });
    setList({ ...EMPTY_LIST, username, loading: true });
    try {
      const next = await from.start(username, ctl.signal);
      const loaded = next && (await loadMore({ ...EMPTY_LIST, username, next, loading: true }, ctl.signal));
      if (ctl.signal.aborted) return;
      setList(loaded ? { ...loaded, loading: false } : { ...EMPTY_LIST, username, error: `${username} has no archived games yet.` });
    } catch (e) {
      if (!ctl.signal.aborted) setList({ ...EMPTY_LIST, username, error: messageOf(e) });
    }
  };

  const loadOlder = async () => {
    const ctl = (abort.current = new AbortController());
    const current = listRef.current;
    setList({ ...current, loading: true, error: null });
    try {
      const next = await loadMore(current, ctl.signal);
      if (!ctl.signal.aborted) setList({ ...next, loading: false });
    } catch (e) {
      if (!ctl.signal.aborted) setList({ ...listRef.current, loading: false, error: messageOf(e) });
    }
  };

  /** Show a site's games, picking up with whoever was looked up there last. */
  const showSite = (id: SiteId) => {
    setSiteId(id);
    save('site', id);
    abort.current?.abort();
    const username = load<string>(SITES[id].userKey, '');
    if (username) search(username, SITES[id]);
    else setList(EMPTY_LIST);
  };

  useEffect(() => showSite(siteId), []);

  // No engine while a live game is on (it may have been started in another tab).
  const locked = !!live && !online;
  useEffect(() => {
    if (!locked || (!source && !play && !train)) return;
    setSource(null);
    setPlay(null);
    setTrain(null);
    history.replaceState(null, '', location.pathname + location.search);
  }, [locked]);
  const refused = () => {
    if (!liveGameId()) return false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return true;
  };

  const openOnline = (id: string) => {
    setTab('play');
    setPlayMode('online');
    setOnline(id);
    history.pushState(null, '', '#online');
    window.scrollTo(0, 0);
  };

  const open = (s: GameSource) => {
    if (refused()) return;
    setSource(s);
    history.pushState(null, '', '#review');
    window.scrollTo(0, 0);
  };

  const back = () => {
    if (/^#(review|play|friend|variant|playground|online|train)$/.test(location.hash)) history.back();
    else {
      setSource(null);
      setPlay(null);
      setFriend(null);
      setOnline(null);
      setTrain(null);
    }
  };

  /** Another game against the computer, in place of the saved one (which goes to the history). */
  const replacePlay = (g: SavedGame) => {
    if (!g.variant) keepBeforePlay(g);
    save(g.variant ? SAVED_VARIANT_KEY : SAVED_GAME_KEY, g);
    setPlay(g);
    window.scrollTo(0, 0);
  };
  const replaceFriend = (g: FriendGame) => {
    if (!isVariantGame(g)) keepBeforeFriend(g);
    saveFriendGame(g);
    setFriend(g);
    window.scrollTo(0, 0);
  };

  const startPlay = (g: SavedGame) => {
    if (refused()) return;
    replacePlay(g);
    if (tab !== 'home') setTab('play'); // so Back from the game (or its review) lands where it was started
    history.pushState(null, '', g.variant ? '#variant' : '#play');
  };

  const startTrain = (s: TrainSession) => {
    if (refused()) return;
    saveSession(s);
    if (!source && tab !== 'home') setTab('train');
    if (!train) history.pushState(null, '', '#train');
    setTrain(s);
    window.scrollTo(0, 0);
  };

  const startFriend = (g: FriendGame) => {
    replaceFriend(g);
    setTab('play');
    history.pushState(null, '', isVariantGame(g) ? '#playground' : '#friend');
  };

  /** Hand a finished game to the review; Back then goes home, not to the old game. */
  const reviewPlayed = (s: GameSource) => {
    setPlay(null);
    setFriend(null);
    setOnline(null);
    setSource(s);
    history.replaceState(null, '', '#review');
    window.scrollTo(0, 0);
  };

  const appLabel = installed ? 'Backup and credits' : 'Install, backup and credits';
  return (
    <div class={`app ${atHome ? 'app-home' : 'app-game'}`}>
      <header class="topbar">
        <button class="brand" onClick={() => (atHome ? showTab('home') : back())} aria-label="Ply home">
          <svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
            <rect x="2" y="2" width="28" height="28" rx="8" class="brand-tile" />
            <path d="M9 22.5h14M11 22.5l1.6-7.5h6.8l1.6 7.5M12.4 15c-1.4-1-2-2.4-2-3.7 0-2.6 2.5-4.3 5.6-4.3s5.6 1.7 5.6 4.3c0 1.3-.6 2.7-2 3.7" class="brand-mark" />
          </svg>
          <span class="brand-name">Ply</span>
          <span class="brand-tag">chess</span>
        </button>
        <div class="topbar-right">
          <span class="topbar-note">Runs locally · Stockfish 19</span>
          <BadgeButton screen={`${tab} ${atHome} ${online ?? ''} ${source?.id ?? ''} ${play?.startedAt ?? ''}`} />
          <MuteButton />
          <SettingsButton class="btn-ghost" />
        </div>
      </header>

      {atHome && <Nav tab={tab} onTab={showTab} onApp={() => setAppOpen(true)} appLabel={appLabel} />}
      <main>
        {restored && atHome && (
          <div class="notice restored-notice" role="status">
            <strong>✓ Your backup is loaded.</strong>
            <button class="btn btn-ghost" onClick={() => setRestored(false)}>
              OK
            </button>
          </div>
        )}
        {locked && (
          <div class="notice live-notice" role="status">
            <span>
              <strong>Your Lichess game is still going.</strong> Stockfish, reviews and training are off until it ends, to keep things fair.
            </span>
            <button class="btn btn-primary" onClick={() => (lichessUser() ? openOnline(live) : clearLive(live))}>
              {lichessUser() ? 'Back to the game' : 'Dismiss'}
            </button>
          </div>
        )}
        {online ? (
          <Online
            key={online}
            id={online}
            onRematch={(id) => {
              setOnline(id);
              window.scrollTo(0, 0);
            }}
            onReview={(g) => reviewPlayed(sourceFromSite(g, lichessUser()?.name ?? ''))} onExit={back} />
        ) : train ? (
          <Train
            session={train}
            flavor={flavor}
            onSession={startTrain}
            onReview={(s) => {
              setTrain(null);
              reviewPlayed(s);
            }}
            onExit={back}
          />
        ) : source ? (
          <Review
            key={source.id}
            source={source}
            preset={preset}
            onPreset={(p) => {
              setPreset(p);
              save('preset', p);
            }}
            flavors={flavors}
            flavor={flavor}
            onFlavor={(f) => {
              setFlavorId(f.id);
              save('engine', f.id);
            }}
            onBack={back}
            onPractice={(game) => startTrain({ kind: 'mistakes', game })}
          />
        ) : play ? (
          <Play
            key={play.startedAt}
            initial={play}
            flavor={flavor}
            onReview={reviewPlayed}
            onNewGame={() => {
              setTab('play');
              back();
            }}
            onNext={(id) => {
              const g = newGame(id);
              save('playPersona', id);
              replacePlay(g);
            }}
            onRematch={() => replacePlay(again(play))}
          />
        ) : friend ? (
          <Friend key={friend.startedAt} initial={friend} onReview={reviewPlayed} onNewGame={back} onRematch={() => replaceFriend({ ...friend, clock: newClock(friend.clock?.minutes ?? 0), autoFlip: load('friendAutoFlip', friend.autoFlip), moves: [], ended: null, startedAt: Date.now() })} />
        ) : (
          <Home
            list={list}
            filters={filters}
            onFilters={setFilters}
            site={site}
            onSite={showSite}
            onSearch={(username) => search(username)}
            onLoadOlder={loadOlder}
            onOpenGame={(g) => open(sourceFromSite(g, list.username))}
            onOpenSource={open}
            onOpenPgn={(pgn) => open(sourceFromPgn(pgn, Object.values(SITES).map((x) => load<string>(x.userKey, ''))))}
            tab={tab}
            onTab={showTab}
            onApp={() => setAppOpen(true)}
            appLabel={appLabel}
            onTrain={startTrain}
            flavor={flavor}
            playHub={{
              mode: playMode,
              onMode: setPlayMode,
              savedGame: (tab === 'home' || (tab === 'play' && playMode === 'stockfish')) ? unfinishedGame(SAVED_GAME_KEY) : null,
              onPlay: (color, level, persona, minutes = 0) => startPlay({ color, level, persona, clock: newClock(minutes), moves: [], resigned: false, startedAt: Date.now() }),
              onResume: () => {
                const g = unfinishedGame(SAVED_GAME_KEY);
                if (g) startPlay(g);
              },
              savedVariantGame: (tab === 'home' || (tab === 'play' && playMode === 'variants')) ? unfinishedGame(SAVED_VARIANT_KEY) : null,
              onPlayVariant: (variant, color, level) => startPlay({
                  variant,
                  startFen: variantById(variant)?.secretQueen ? secretQueenStart(Math.random) : undefined,
                  color,
                  level,
                  moves: [],
                  resigned: false,
                  startedAt: Date.now(),
                }),
              onResumeVariant: () => {
                const g = unfinishedGame(SAVED_VARIANT_KEY);
                if (g) startPlay(g);
              },
              onPlayCustom: (custom, color, level) => startPlay({ variant: CUSTOM_ID, custom, color, level, moves: [], resigned: false, startedAt: Date.now() }),
              savedVariantFriendGame: (tab === 'home' || (tab === 'play' && playMode === 'variants')) ? unfinishedFriendGame(true) : null,
              onResumeVariantFriend: () => {
                const g = unfinishedFriendGame(true);
                if (g) startFriend(g);
              },
              onOpenOnline: openOnline,
              onReviewOnline: (g, username) => open(sourceFromSite(g, username)),
              savedFriendGame: (tab === 'home' || (tab === 'play' && playMode === 'friend')) ? unfinishedFriendGame() : null,
              onPlayFriend: (white, black, autoFlip, rules) => startFriend({ white, black, autoFlip, ...rules, moves: [], ended: null, startedAt: Date.now() }),
              onResumeFriend: () => {
                const g = unfinishedFriendGame();
                if (g) startFriend(g);
              },
            }}
          />
        )}
      </main>

      {settingsOpen && <BoardSettings onClose={() => setSettingsOpen(false)} />}

      <DailyToast />

      {appOpen && <AppPanel onClose={() => setAppOpen(false)} />}

      {!atHome && (
        <footer class="footer muted">
          <Credits />
        </footer>
      )}
    </div>
  );
}
