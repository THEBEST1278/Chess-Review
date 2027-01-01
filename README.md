# Ply: chess game review in the browser

Type a Chess.com or Lichess username, pick a game, and get a move-by-move Stockfish review with
Chess.com-style classifications, Lichess-method accuracy, an eval graph, and arrows.
You can also try your own moves from any position in a review, or play Stockfish at
one of eight levels and then review that game, or train with puzzles, openings and endgames.
No accounts needed, no backend, no database, no analytics. The only network calls go to
`api.chess.com` and `lichess.org` (enforced with a Content-Security-Policy in `index.html`).

## Run it

Requires **Node.js 20.19+ or 22.12+** (Vite 8's minimum; the scripts stop with a clear
message on older versions). Works on Windows, macOS, and Linux.

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # Vitest unit tests
npm run build        # static site in dist/
npm run preview      # serve dist/ locally at http://localhost:4173
```

`dist/` is plain static files and works on any static host, including under a sub-path,
with no special headers. Browsers block Web Workers and WASM on `file://`, so to open the
build locally, serve it (`npm run preview`, or `python3 -m http.server -d dist`) rather
than double-clicking `index.html`.

### Hosting on GitHub Pages (use it on your phone)

`.github/workflows/deploy.yml` tests, builds, and publishes the site on every push to
`main`. One-time setup in the GitHub repository: **Settings → Pages → Source: GitHub
Actions**. The site is then at `https://businessempirehtml.github.io/Chess-Review/`. On a
phone, use **Add to Home Screen** (Safari's Share menu, or Chrome's ⋮ menu) to open it
full-screen with its own icon; it then works offline too (see below). Analysis is slower on phones than on a computer, so the
**Fast** depth is a good choice there.

### Optional: the full-strength engine

```bash
npm run build:full
```

This also ships Stockfish 19 with the full neural network (a ~99 MB `.wasm`) and adds an
engine picker to the review screen. It is opt-in because some hosts reject single files
that large (for example, Cloudflare Pages caps files at 25 MiB). The default build ships
only the 1.8 MB "lite" network.

## How it works

- **Engine:** the `stockfish` npm package (v19, by nmrugg), bundled locally from
  `node_modules` into `public/engine/`. The app runs the single-threaded WASM build as a
  **pool of 2–4 Web Workers**, each searching a different position. That uses several
  cores without `SharedArrayBuffer`, so it needs no COOP/COEP headers. Every position is
  searched with MultiPV 2 at the chosen depth (Fast 12 / Standard 16 / Deep 20), and moves
  fill in as they finish. The position you're looking at jumps to the front of the queue.
- **Cache:** raw engine output is stored in IndexedDB, keyed by game URL (or a PGN
  fingerprint), engine, and depth. Classifications are recomputed from it on every load,
  so editing the thresholds re-grades cached games instantly.
- **Openings:** the CC0 [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings)
  TSVs are vendored in `data/openings/` and compiled into a position-keyed lookup at build
  time. Transpositions still count as book. The lookup loads lazily as its own chunk.

## Practice and play

- **Try your own moves during a review.** The board is playable at every move.
  Playing the move from the actual game just steps forward. Any other move starts a
  side line. Stockfish answers for the other side (turn off "Stockfish replies" to
  play both sides), and each of your tries gets the same Best/Mistake/Blunder grade
  and explanation as a game move. "Back to game" (or Esc) returns to the move you
  branched from.
- **Premoves.** While Stockfish is thinking you can queue your next move (shown in blue).
  It plays the moment Stockfish answers if it is still legal, and is dropped otherwise.
  Click an empty square to cancel; premoved promotions become queens. Toggle in board settings.
- **Play Stockfish.** Play → Stockfish starts a game as White, Black, or a
  random color at levels 1–8. Take-backs are allowed, and the game survives a page
  refresh. When it ends, "Review this game" opens the full review.

Stockfish's own strength limiter bottoms out around 1320 Elo, so the lower levels
work differently. Each level searches to a shallow depth with several candidate
lines and picks one at random, weighted by how much it gives up:
`weight = exp(-winPercentLoss / temperature)`. Low levels also sometimes play a
random legal move. All of these numbers are in **`src/config/play.ts`**.

- **Play a friend in person.** Play → A friend: two players take turns on one device. The
  board can turn to face whoever is to move. Take-backs, agreed draws and resigning work,
  the game survives a refresh, and it can be reviewed afterwards.
- **Variants.** Play → Variants. **Frogs**: each side's knights are replaced by two frogs,
  which jump to any empty square but never capture. The opponent is Fairy-Stockfish 14,
  patched to know the frog (`vendor/fairy-ply/`), because normal Stockfish only knows normal
  chess. **Russian Roulette**: every moved piece has a 1 in 6 chance to explode, at most five
  per side (`ROULETTE` in the config), against normal Stockfish, which doesn't plan for the
  explosions. **Fog of War**: you only see what your pieces
  reach, and win by capturing the king. The engine is fogged too: `src/lib/fog.ts` gives it a
  guess built from what its side has seen, never the real board. (Every
  finished variant game can be replayed move by move with nothing hidden.) **Secret Queen**: one
  random pawn per side is a queen in disguise until it moves or checks like one; Stockfish is
  told yours is a pawn. **Snail Chess**: each side's
  immortal snail crawls toward the enemy king every three moves; `src/lib/snail.ts` tells
  Stockfish what they are up to. **Wildebeest**: knights that can also jump 3+1. **Atomic**:
  captures explode. **Meteors**: every 2 to 3 moves one destroys a random square. **Custom**: a
  playground where you drag any pieces onto the board, mix Atomic, Meteors and Russian Roulette, and play the result against
  Stockfish or a friend on the same device (`src/lib/custom.ts`, `src/ui/Playground.tsx`). Every variant except Fog of War and Secret Queen (hidden information, one screen) can also be played against a friend on
  the same device. Variants are listed in `src/config/variants.ts`; their rules are in
  `src/lib/variantRules.ts`, checked against the engine by the tests.

## Tuning classifications

Every threshold lives in **`src/config/classification.ts`**. EPL is the drop in expected
points (win% / 100, from the mover's view) of the played move compared with the best move.

| Class | Rule (defaults) |
| --- | --- |
| Book | Still in a known opening line (position-based, max 40 plies) |
| Brilliant | Best or ≤ 0.02 EPL, **and** a sacrifice of ≥ 2 points, **and** mover's win% < 90 before, **and** ≥ 40 after |
| Great | The engine's top move, **and** the second-best move loses ≥ 0.10 EP |
| Best | The engine's top move (or an exact tie, or any move that checkmates) |
| Excellent / Good / Inaccuracy / Mistake | EPL ≤ 0.02 / 0.05 / 0.10 / 0.20 |
| Tricky | A Good or Inaccuracy move that sets a problem (a sacrifice, or a new threat: mate in one or winning ≥ 2 points), where the opponent's best reply beats their second-best by ≥ 0.10 EP and the best move isn't itself a trick. Plain trades don't count. Chess.com also weighs the player's rating; Ply doesn't. |
| Blunder | EPL > 0.20 |
| Miss | The opponent's previous move was a Mistake or Blunder, and this move's EPL is ≥ 0.10 |

Three refinements go beyond the base rules. The first two are switches in the config file.
- `great.excludeRecaptures` (on): a plain recapture on the square just captured on is shown
  as Best, not Great.
- `miss.keepBlunderIfWorseThanBefore` (on): if a move both fails to punish an error *and*
  leaves you worse off than before that error, it keeps its Mistake/Blunder label.
- **Sacrifices** are measured by a capture-only search, relative to the most
  material-preserving legal alternative. So a forced loss (escaping a fork) is not a
  "sacrifice", but leaving a piece hanging when it could have been saved is.

**Accuracy** follows Lichess (`src/lib/accuracy.ts`): per-move accuracy, then the average
of a volatility-weighted mean and a harmonic mean. Lichess's source adds a +1 "uncertainty
bonus" to each move. It is off by default here to match the stated formula; set
`ACCURACY.uncertaintyBonus = 1` to match lichess.org exactly.

## Project layout

```
scripts/        copy-engine.mjs (Stockfish → public/engine), build-openings.mjs (TSV → JSON)
data/openings/  vendored lichess chess-openings TSVs (CC0)
src/config/     classification.ts: all thresholds · play.ts: bot levels
src/lib/        winprob, accuracy, material (sacrifice search), classify, review,
                explain, openings, pgn, chesscom (API client), cache (IndexedDB), storage,
                explore (side lines, grading tries), botpick (bot move choice), play
src/engine/     uci.ts (UCI parser), engine.ts (worker wrapper), pool.ts (worker pool),
                interactive.ts (dedicated worker for practice and play)
src/ui/         Preact components: App, Home, Review, Board (chessground), EvalBar,
                EvalGraph, MoveList, Badge, ExplorePanel, Play, PlayHub, PlaySetup, Friend,
                useAnalysis, useExplore
tests/          Vitest suites (classification, accuracy, mate edge cases, UCI, API, cache)
```

## Chess.com API

Uses the public, no-auth endpoints `/pub/player/{user}/games/archives` and the monthly
archive URLs it returns. Months load one at a time (Chess.com asks for serial requests).
Variant games (chess960 etc.) are hidden. The response parsing is defensive and covered
by tests against the documented shape. Those fixtures were not captured from the live API,
because the build sandbox couldn't reach it.

## Lichess API

Games come from `/api/games/user/{user}` ([docs](https://lichess.org/api)), 50 at a time and
only normal chess. No login needed. The tests follow the examples in those docs; loading games was also checked against the live site.
`src/lib/sites.ts` puts both sites behind one interface.

**Playing online** (Play → Online) uses the Board API with an optional Lichess login (OAuth with
PKCE, `src/lib/lichessAuth.ts`). The token can only play games (`board:play`), is kept in this
browser's storage and is revoked on log out. Lichess's own rules apply: strangers are paired in
rapid games or slower (5+5 is the quickest here), friends can also be challenged to blitz, and there is no bullet. Normal and
Atomic chess only, since Lichess doesn't know Ply's other variants.

There is a chat with your opponent (it can be hidden) and a rematch button with colors swapped. The
API has no rematch call, so a rematch is sent as a challenge with the same clock and rules.

After a rated game, both rating changes come from the finished game (`/game/export/{id}`), since the live stream leaves them out.

Engine help during a live game is cheating, so Stockfish games and reviews are locked in every
Ply tab until it ends (`src/ui/liveGame.ts`).

The rating card on that screen uses `/api/user/{user}/rating-history` and the last rated games (`src/lib/ratings.ts`,
`src/ui/RatingCard.tsx`). Nothing of it is stored.

## Guess the move

Train → Famous games: play the winner's side of a classic, move by move. The games and their notes are in
`src/config/famousGames.ts` (moves checked against the PGN Mentor collection). Stockfish rated every sensible move
beforehand (`node scripts/build-guess.mjs` writes `data/guess/ratings.json`), so no engine runs while you play.
A guess scores 3 for the same move or one that is as good, 1 for another good move (`GUESS` in the same config).

## Badges

The trophy button at the top opens them; nothing pops up by itself, a new one only puts a dot on the button. They are
listed in `src/config/badges.ts` and worked out from saved progress (`src/lib/badges.ts`). Once earned, a badge stays.

## Opponents with a personality

Play → Stockfish has eight characters besides the plain levels (`src/config/personas.ts`). Stockfish rates the moves;
each character adds its own taste (`src/lib/persona.ts`), such as taking things, pushing pawns or aiming at the king, and
picks among the moves that don't give up more than its limit. Wins are kept in this browser.

They form a ladder (`src/lib/ladder.ts`): beating one unlocks the next, and beating all eight unlocks a stronger "II" version
of each. "Play anyone, in any order" turns the locks off.
The ladder is drawn as a road (`src/lib/path.ts`, `src/ui/LadderPath.tsx`) that your pawn climbs, becoming a queen at the end.

## Clocks

Normal games against Stockfish, the characters or a friend can have 3, 5 or 10 minutes a side (`src/lib/clock.ts`). The first
move is free, the clock stops while the game is off screen, and each character spends time at its own pace.

## Hints and GIFs

In a normal game against Stockfish or a character, Hint points out a piece, then its move. A win with a hint gets the green ✓, like
one with a take-back.

Share GIF (after a game, or in a review) draws the game in your flat board's look and encodes it in the browser
(`src/ui/drawGif.ts`, `src/lib/gif.ts`); nothing is uploaded. It shows the best moment (`src/lib/clip.ts`: a brilliant or great move
once the review is done, else the ending) or the whole game.

## Past games

Normal games against Stockfish, the characters or a friend are kept in this browser (`src/lib/history.ts`), the latest 500, and
listed under Games → In Ply with your record against each opponent. A game moves there when it ends, or when a new one replaces it
after at least five moves. Variants are not kept.

## Daily goal

The home screen keeps a small goal for each day (`src/lib/daily.ts`), such as 5 puzzles or 1 game, and counts the days in a row.
Solved puzzles count, also in a rush or from your own mistakes, and so do finished games of any kind; a game given up within
the first 10 moves doesn't. Days follow the device's clock.

## Training

The **Train** tab has three kinds of practice. Progress stays in this browser.

- **Puzzles**: 5,206 of them, bundled from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0) by
  `scripts/build-puzzles.mjs`: for each theme an even spread of ratings, popular ones only. Your rating
  picks the next puzzle; only the first try counts, and any checkmate is accepted.
- **Puzzle rush**: three minutes, three misses, harder with every puzzle solved (`src/lib/rush.ts`). It leaves your
  puzzle rating alone.
- **My games**: the mistakes, blunders and missed chances of your reviewed games, as puzzles
  (`src/lib/mistakes.ts`). "Check 5 games" looks through your latest games at Fast depth. Any move about
  as good as the best one counts, and solved ones come back like the openings do.
- **Openings**: lines in `src/config/openings.ts`, or your own. Follow the arrows once, then play from
  memory. A clean run brings the line back after 1, 3, 7, 16, 35 and 90 days (`src/lib/drill.ts`).
- **Endgames**: positions in `src/config/endgames.ts` against full-strength Stockfish, which points out
  the move that gives away the win or the draw.

Training is locked while an online game is on, like the engine.

## Offline and backup

- **Offline**: every build writes a service worker, `sw.js`, with a list of all files and their hashes
  (`scripts/offline-plugin.ts`, `scripts/service-worker.js`). It keeps a copy of the site (about 6 MB; not the optional
  full-strength engine) on the device. The page itself is always asked for online first, so a refresh gets the newest version.
- **Backup**: "Install, backup and credits" at the end of the home screen saves everything kept in the browser to a JSON file, and
  loads it again (`src/lib/backup.ts`). The Lichess login is left out. A new `localStorage` key has to be added to the list there.

## Stats and sounds

- **Stats** adds up the games you review: accuracy over time, results by opening, and mistakes per 100 moves in
  the opening, middlegame and endgame (`src/lib/stats.ts`). Kept in this browser, up to 500 games.
- **Sounds** (`src/ui/sounds.ts`): the pieces are wood recordings in `public/sounds`, from Kenney's
  [Impact Sounds](https://kenney.nl/assets/impact-sounds) (CC0), brightened and trimmed; the rest is made with Web
  Audio. The speaker button mutes them.

## Keyboard

`←` / `→` step through moves (or through a side line) · `Home` / `End` jump to the start or
end · `Esc` leaves a side line · `F` flips the board.

## Board settings

**3D board**: a real 3D board with its own modelled pieces, variant pieces included. Drag an empty part of it to look around.
Skins: Classic (in your board colors), Atomic (chunky outlined pieces, warning tape), and four in glass and resin with
their own boards: Emerald, Ruby, Sea Glass and Cosmos (`src/ui/board3d/glass.ts`).
It is drawn with three.js, bundled with the app and only downloaded once 3D is switched on (`src/ui/board3d/`). The Custom
board editor stays flat, and so does the board on browsers without WebGL.

**Material counter**: each end of the board shows the pieces that player has taken and how far ahead they are
(`src/lib/captured.ts`). A frog counts 2 and a wildebeest 5.

The gear button (top bar, next to the board controls, or **Board** during a game) opens the
board settings: 10 color themes plus custom colors, 9 piece sets, and view options
(coordinates, legal-move dots, last-move highlight, best-move arrows, move badges, eval
bar, animation speed). For games there are also Confirm moves (a ✓ before a move counts) and Always promote to a queen. Choices are saved in the browser. Themes and piece sets live in
`src/ui/boardPrefs.ts`.

Piece sets in `public/pieces/` come from [lichess-org/lila](https://github.com/lichess-org/lila)
(only freely licensed ones): Classic/cburnett by Colin M.L. Burnett (GPLv2+), Merida by
Armando Hernandez Marroquin (GPLv2+), Chessnut by Alexis Luengas (Apache 2.0), MPChess by
Maxime Chupin (GPLv3+), Fantasy/Spatial/Celtic by Maurizio Monge (MIT), Pixel by RhosGFX
(CC0 1.0), Shapes by flugsio (CC BY-SA 4.0).

## Licenses

App code: GPL-3.0-or-later (it bundles Stockfish, Fairy-Stockfish and chessground, all GPL-3.0).
Openings dataset: CC0. Fonts: Manrope and JetBrains Mono (OFL), bundled via Fontsource.

three.js: MIT.
