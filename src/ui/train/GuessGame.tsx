import { useEffect, useMemo, useState } from 'preact/hooks';
import { GUESS, type FamousGame } from '../../config/famousGames';
import { isPromotion, legalDests, replay } from '../../lib/explore';
import { famousPgn, famousPlies, gradeOf, guessesOf, heroOf, loadRatings, noteOn, percentOf, plyLabel, pointsOf, verdictsOf, type Ratings, type Verdict } from '../../lib/guess';
import type { Classification } from '../../lib/types';
import { Board } from '../Board';
import { MoveList } from '../MoveList';
import type { GameSource } from '../Review';
import { play } from '../sounds';
import { pliesOf, ReplayControls, useReplay } from '../variantView';
import { BoardButtons, NextButton, TrainBar, useOrientation } from './parts';
import { loadGuessRun, saveGuessBest, saveGuessRun } from './progress';

const OPENING_MS = 260;
const REPLY_MS = 500;
const TRY_MS = 1100;
/** After the right move, if there is nothing to read. */
const ONWARD_MS = 900;

const BADGES: Record<Verdict, Classification> = { same: 'best', better: 'great', equal: 'excellent', good: 'good', miss: 'mistake' };
const MARKS: Record<Verdict, [string, string]> = { same: ['★', 'The same move'], better: ['+', 'Better'], equal: ['✓', 'Just as good'], good: ['~', 'A good move'], miss: ['✗', 'Missed'] };

const points = (n: number) => `${n} point${n === 1 ? '' : 's'}`;

export function GuessGame(props: { game: FamousGame; onReview: (s: GameSource) => void; onExit: () => void }) {
  const [ratings, setRatings] = useState<Ratings | null>(null);
  const [error, setError] = useState(false);
  const [round, setRound] = useState(0);
  const fetchAll = () => {
    setError(false);
    loadRatings().then(setRatings, () => setError(true));
  };
  useEffect(fetchAll, []);
  if (ratings) return <Round key={round} {...props} rows={ratings[props.game.id] ?? []} onAgain={() => setRound((n) => n + 1)} />;
  return (
    <div class="card play-status train-note">
      {error ? (
        <>
          <span class="error">This game could not be loaded. Are you offline?</span>
          <div class="play-actions">
            <button class="btn btn-primary" onClick={fetchAll}>
              Try again
            </button>
            <button class="btn btn-ghost" onClick={props.onExit}>
              Back
            </button>
          </div>
        </>
      ) : (
        <span class="muted">Setting up the board…</span>
      )}
    </div>
  );
}

function Marks({ verdicts, total }: { verdicts: Verdict[]; total: number }) {
  return (
    <div class="rush-marks guess-marks">
      {Array.from({ length: total }, (_, i) => {
        const v = verdicts[i];
        return (
          <span key={i} class={v ? `guess-${v}` : ''} title={v && MARKS[v][1]}>
            {v ? MARKS[v][0] : ''}
          </span>
        );
      })}
    </div>
  );
}

function Round({ game, rows, onReview, onExit, onAgain }: { game: FamousGame; rows: string[]; onReview: (s: GameSource) => void; onExit: () => void; onAgain: () => void }) {
  const plies = useMemo(() => famousPlies(game), [game]);
  const spots = useMemo(() => guessesOf(game, plies), [game]);
  const hero = heroOf(game);
  const { orientation, flip } = useOrientation(game.you);
  const [guesses, setGuesses] = useState<string[]>(() => {
    const run = loadGuessRun();
    return run?.id === game.id && run.guesses.length < spots.length ? run.guesses : [];
  });
  /** Moves of the game on the board. */
  const [at, setAt] = useState(() => (guesses.length ? spots[guesses.length] : 0));
  /** What happens to the last guess: it is on the board, or the move of the game is. */
  const [stage, setStage] = useState<'guess' | 'tried' | 'answer'>('guess');
  const [before, setBefore] = useState<number | undefined>(undefined);
  const [over, setOver] = useState(false);

  const verdicts = verdictsOf(rows, plies, spots, guesses);
  const verdict = stage === 'guess' ? null : verdicts[verdicts.length - 1];
  const guess = guesses[guesses.length - 1];
  const spot = stage === 'guess' ? spots[guesses.length] : spots[guesses.length - 1];
  const answer = plies[spot ?? 0];
  const note = noteOn(game, answer);
  const last = guesses.length === spots.length;
  const score = pointsOf(verdicts);
  const percent = percentOf(verdicts, spots.length);

  const onward = () => {
    if (last) {
      setBefore(saveGuessBest(game.id, percent));
      saveGuessRun(null);
      setOver(true);
      play('over');
    } else setStage('guess');
  };

  // The game plays itself up to the next guess.
  const moving = !over && stage === 'guess' && at === spot;
  useEffect(() => {
    if (over || stage !== 'guess' || at >= spot) return;
    const timer = setTimeout(() => setAt(at + 1), guesses.length ? REPLY_MS : OPENING_MS);
    return () => clearTimeout(timer);
  }, [at, stage, over]);

  // Your move stays for a moment, then the real one is played.
  useEffect(() => {
    if (stage !== 'tried') return;
    const timer = setTimeout(() => {
      setAt(spot + 1);
      setStage('answer');
    }, TRY_MS);
    return () => clearTimeout(timer);
  }, [stage]);
  const waits = verdict !== 'same' || !!note || last;
  useEffect(() => {
    if (stage !== 'answer' || waits) return;
    const timer = setTimeout(onward, ONWARD_MS);
    return () => clearTimeout(timer);
  }, [stage]);

  const enter = (uci: string) => {
    if (!moving) return;
    const next = [...guesses, uci];
    setGuesses(next);
    saveGuessRun({ id: game.id, guesses: next });
    const [v] = verdictsOf(rows.slice(guesses.length), plies, spots.slice(guesses.length), [uci]);
    play(v === 'miss' ? 'bad' : 'good', 120);
    if (uci && v !== 'same') return setStage('tried');
    setAt(spot + 1);
    setStage('answer');
  };

  const { at: replayAt, goTo } = useReplay(over, plies.length);
  const attempt = stage === 'tried' ? pliesOf(replay(answer.fenBefore, [guess]))[0] : undefined;
  const on = over ? replayAt : at;
  const shown = attempt ?? (on > 0 ? plies[on - 1] : undefined);
  const fen = shown?.fenAfter ?? plies[0].fenBefore;
  const tried = guess && stage !== 'guess' ? pliesOf(replay(answer.fenBefore, [guess]))[0]?.san : '';

  const TEXT: Record<Verdict, string> = {
    same: `Yes! ${hero} played ${answer.san}`,
    better: `${tried} is even better!`,
    equal: `${tried} is just as good!`,
    good: `${tried} is a good move`,
    miss: guess ? `${tried} isn’t the one` : `${hero} played ${answer.san}`,
  };
  const DETAIL: Record<Verdict, string> = {
    same: points(GUESS.points.same),
    better: `${points(GUESS.points.better)} · ${hero} played ${answer.san}`,
    equal: `${points(GUESS.points.equal)} · ${hero} played ${answer.san}`,
    good: `${points(GUESS.points.good)} · ${hero} played ${answer.san}`,
    miss: guess ? `${hero} played ${answer.san}` : 'No points for this one',
  };
  const count = `${guesses.length + (stage === 'guess' ? 1 : 0)} of ${spots.length} · ${points(score)}`;
  const [title, detail, tone] = over
    ? ([game.title, `${percent}% · ${points(score)} of ${spots.length * GUESS.points.same}`, undefined] as const)
    : verdict
      ? ([TEXT[verdict], DETAIL[verdict], verdict === 'miss' ? 'bad' : 'good'] as const)
      : moving
        ? ([`What did ${hero} play?`, count, undefined] as const)
        : ([guesses.length ? `${game.you === 'w' ? 'Black' : 'White'} plays…` : 'The opening…', guesses.length ? count : `Your turn from move ${game.from}`, undefined] as const);

  const review = () => onReview({ id: `famous/${game.id}`, pgn: famousPgn(game), white: { name: game.white }, black: { name: game.black }, subtitle: `${game.title} · ${game.place}, ${game.year}` });

  return (
    <div class="play">
      <section class="board-col">
        {/* The sounds come with the move itself, not from here. */}
        <TrainBar color={game.you} title={title} note={detail} tone={tone} quiet />
        <div class="board-row">
          <Board
            fen={fen}
            orientation={orientation}
            lastMove={shown && [shown.from, shown.to]}
            classification={verdict && !over ? (attempt ? BADGES[verdict] : verdict === 'same' ? 'best' : undefined) : undefined}
            arrows={[]}
            inCheck={!!shown && /[+#]$/.test(shown.san)}
            mate={!!shown && shown.san.endsWith('#')}
            plyKey={attempt ? `t${spot}` : on}
            movable={{ color: moving ? (game.you === 'w' ? 'white' : 'black') : undefined, dests: moving ? legalDests(fen) : new Map(), isPromotion: (a, b) => isPromotion(fen, a, b), onMove: enter }}
          />
        </div>
        {over && <ReplayControls at={replayAt} length={plies.length} goTo={goTo} />}
      </section>

      <section class="side">
        <div class="card play-status">
          <span class="play-result">{over ? gradeOf(percent) : game.title}</span>
          {over ? (
            <>
              <strong class="guess-score">{percent}%</strong>
              <span class={before !== undefined && percent > before ? 'rush-record' : 'muted'}>
                {before === undefined ? `${points(score)} of ${spots.length * GUESS.points.same}` : percent > before ? `New best! It was ${before}%.` : `Your best is ${before}%.`}
              </span>
              <Marks verdicts={verdicts} total={spots.length} />
              <span class="muted guess-key">★ same move · + better · ✓ just as good · ~ good · ✗ missed</span>
              <div class="play-actions">
                <NextButton onClick={onExit}>More games</NextButton>
                <button class="btn" onClick={onAgain}>
                  Try again
                </button>
                <button class="btn" onClick={review}>
                  Review it
                </button>
              </div>
            </>
          ) : (
            <>
              <span class="muted">
                {game.white} – {game.black} · {game.place}, {game.year}
              </span>
              {stage === 'answer' && note ? (
                <p class="guess-note">
                  <strong>{plyLabel(answer)}</strong> {note}
                </p>
              ) : (
                !guesses.length && <p class="guess-note">{game.story}</p>
              )}
              <Marks verdicts={verdicts} total={spots.length} />
              <div class="play-actions">
                {stage === 'answer' && waits ? (
                  <NextButton key={spot} onClick={onward}>
                    {last ? 'See your score' : 'Next move'}
                  </NextButton>
                ) : !guesses.length && at < spot ? (
                  <button class="btn" onClick={() => setAt(spot)}>
                    Skip the opening
                  </button>
                ) : (
                  <button class="btn" disabled={!moving} onClick={() => enter('')}>
                    Show me
                  </button>
                )}
              </div>
            </>
          )}
        </div>
        <div class="card moves-card">
          <MoveList plies={over ? plies : plies.slice(0, at)} moves={[]} current={on} onSelect={(n) => over && goTo(n)} badges={false} />
        </div>
        <BoardButtons flip={flip} onExit={onExit} />
      </section>
    </div>
  );
}
