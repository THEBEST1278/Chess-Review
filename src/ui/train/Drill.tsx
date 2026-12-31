import { useEffect, useMemo, useState } from 'preact/hooks';
import { grade, pliesOfLine, whenDue, type DrillLine } from '../../lib/drill';
import { isPromotion, legalDests, replay } from '../../lib/explore';
import { save } from '../../lib/storage';
import { Board } from '../Board';
import { MoveList } from '../MoveList';
import { pliesOf, START } from '../variantView';
import { BoardButtons, NextButton, TrainBar, useOrientation } from './parts';
import { CARDS_KEY, loadCards } from './progress';

const REPLY_MS = 450;
const WRONG_MS = 800;

interface Props {
  lines: DrillLine[];
  onExit: () => void;
}

export function Drill({ lines, onExit }: Props) {
  const [n, setN] = useState(0);
  const [again, setAgain] = useState(0);
  return (
    <OneLine
      key={`${n}.${again}`}
      line={lines[n]}
      count={lines.length > 1 ? `${n + 1} of ${lines.length}` : ''}
      last={n === lines.length - 1}
      retry={again > 0}
      onAgain={() => setAgain(again + 1)}
      onNext={() => {
        if (n === lines.length - 1) return onExit();
        setAgain(0);
        setN(n + 1);
      }}
      onExit={onExit}
    />
  );
}

interface OneProps {
  line: DrillLine;
  count: string;
  last: boolean;
  /** Straight to playing it from memory. */
  retry: boolean;
  onAgain: () => void;
  onNext: () => void;
  onExit: () => void;
}

/** Follow the arrows once if the line is new, then play it from memory. */
function OneLine({ line, count, last, retry, onAgain, onNext, onExit }: OneProps) {
  const plies = useMemo(() => pliesOfLine(line), []);
  const you = line.color;
  const { orientation, flip } = useOrientation(you);
  const [stage, setStage] = useState<'learn' | 'recall'>(() => (!retry && !loadCards()[line.key]?.level ? 'learn' : 'recall'));
  const [pos, setPos] = useState(0);
  const [wrong, setWrong] = useState<string | null>(null);
  const [mistakes, setMistakes] = useState(0);
  /** The move was missed (or asked for), so point it out. */
  const [helped, setHelped] = useState(false);
  const [due, setDue] = useState<number | null>(null);

  const ended = pos === plies.length;
  const expected = plies[pos];
  const yours = !ended && expected.color === you;
  const fen = expected?.fenBefore ?? plies[plies.length - 1].fenAfter;

  useEffect(() => {
    if (ended || yours) return;
    const timer = setTimeout(() => setPos(pos + 1), REPLY_MS);
    return () => clearTimeout(timer);
  }, [pos, stage]);

  useEffect(() => {
    if (!wrong) return;
    const timer = setTimeout(() => setWrong(null), WRONG_MS);
    return () => clearTimeout(timer);
  }, [wrong]);

  useEffect(() => {
    if (!ended || stage !== 'recall') return;
    const cards = loadCards();
    const card = grade(cards[line.key], mistakes === 0, Date.now());
    save(CARDS_KEY, { ...cards, [line.key]: card });
    setDue(card.due);
  }, [ended, stage]);

  const help = () => {
    setHelped(true);
    setMistakes(mistakes + 1);
  };
  const onMove = (uci: string) => {
    if (!yours || wrong) return;
    if (uci === expected.uci) {
      setHelped(false);
      return setPos(pos + 1);
    }
    setWrong(uci);
    if (stage === 'recall') help();
  };

  const attempt = wrong && yours ? pliesOf(replay(fen, [wrong]))[0] : undefined;
  const shown = attempt ?? plies[pos - 1];
  const show = yours && !wrong && (stage === 'learn' || helped);
  const moving = yours && !wrong;
  const clean = mistakes === 0;
  const learned = ended && stage === 'learn';
  const finished = ended && stage === 'recall';

  const title = learned
    ? 'Now from memory'
    : finished
      ? clean
        ? 'Perfect!'
        : `${mistakes} to work on`
      : wrong
        ? 'Not in this line'
        : show
          ? `Play ${expected.san}`
          : yours
            ? 'What do you play here?'
            : '…';

  return (
    <div class="play">
      <section class="board-col">
        <TrainBar color={you} title={title} note={`${line.name}${count && ` · ${count}`}`} tone={wrong || (finished && !clean) ? 'bad' : finished ? 'good' : undefined} />
        <div class="board-row">
          <Board
            fen={shown?.fenAfter ?? START}
            orientation={orientation}
            lastMove={shown && [shown.from, shown.to]}
            classification={attempt ? 'mistake' : undefined}
            arrows={show ? [{ from: expected.from, to: expected.to, classification: 'best' }] : []}
            inCheck={!!shown && /[+#]$/.test(shown.san)}
            mate={!!shown && shown.san.endsWith('#')}
            plyKey={attempt ? `x${wrong}` : `${stage}${pos}`}
            movable={{ color: moving ? (you === 'w' ? 'white' : 'black') : undefined, dests: moving ? legalDests(fen) : new Map(), isPromotion: (a, b) => isPromotion(fen, a, b), onMove }}
          />
        </div>
      </section>

      <section class="side">
        <div class={`card play-status ${finished ? (clean ? 'outcome-win' : 'outcome-loss') : ''}`}>
          <span class="play-result">{line.course}</span>
          {learned ? (
            <>
              <span class="muted">You’ve seen the line. Play it again without the arrows.</span>
              <div class="play-actions">
                <NextButton
                  onClick={() => {
                    setStage('recall');
                    setPos(0);
                  }}
                >
                  From memory
                </NextButton>
                <button class="btn" onClick={() => setPos(0)}>
                  Show me again
                </button>
              </div>
            </>
          ) : finished ? (
            <>
              <span class="muted">{clean ? due && `You’ll see it again ${whenDue(due, Date.now())}.` : 'Run it once without mistakes to learn it.'}</span>
              <div class="play-actions">
                {clean ? (
                  <NextButton onClick={onNext}>{last ? 'Done' : 'Next line'}</NextButton>
                ) : (
                  <>
                    <NextButton onClick={onAgain}>Try again</NextButton>
                    <button class="btn" onClick={onNext}>
                      {last ? 'Done' : 'Next line'}
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <span class="muted">{stage === 'learn' ? 'New line: follow the arrows first.' : 'From memory: play your side’s moves.'}</span>
              {stage === 'recall' && (
                <div class="play-actions">
                  <button class="btn" disabled={!moving || helped} onClick={help}>
                    Show move
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        <div class="card moves-card">
          <MoveList plies={plies.slice(0, pos)} moves={[]} current={pos} onSelect={() => undefined} badges={false} />
        </div>
        <BoardButtons flip={flip} onExit={onExit} />
      </section>
    </div>
  );
}
