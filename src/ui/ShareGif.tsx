import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { highlight, type Clip } from '../lib/clip';
import type { Classification, Color } from '../lib/types';
import { useBoardPrefs } from './boardPrefs';
import { makeGif, type GifGame } from './drawGif';

interface Props {
  game: GifGame;
  /** The verdict on each move, once a review has them. */
  verdicts?: ({ classification: Classification } | null | undefined)[];
  you?: Color;
  orientation: 'white' | 'black';
  class?: string;
}

const NONE: NonNullable<Props['verdicts']> = [];
/** As text: the page's security policy doesn't show images from blob: addresses. */
const dataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
const sizeText = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);

function GifDialog({ game, verdicts = NONE, you, orientation, onClose }: Props & { onClose: () => void }) {
  const prefs = useBoardPrefs();
  const length = game.plies.length;
  const best = useMemo(() => highlight(length, verdicts, (i) => game.plies[i].color, you), [game, verdicts, you]);
  const isAll = best.from === 0 && best.to === length;
  const [whole, setWhole] = useState(false);
  const clip: Clip = whole ? { ...best, from: 0, to: length } : best;
  const star = clip.star ? verdicts[clip.star - 1]?.classification : undefined;
  const [made, setMade] = useState<{ url: string; image: string; file: File } | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const close = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const ctl = new AbortController();
    let url = '';
    setMade(null);
    setError(null);
    setProgress(0);
    makeGif(game, clip, star, orientation, prefs, ctl.signal, setProgress)
      .then(async (blob) => {
        const image = await dataUrl(blob);
        if (ctl.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setMade({ url, image, file: new File([blob], 'ply-game.gif', { type: 'image/gif' }) });
      })
      .catch(() => !ctl.signal.aborted && setError('Couldn’t make the GIF in this browser.'));
    return () => {
      ctl.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [clip.from, clip.to, clip.star, star, orientation, prefs]);

  useEffect(() => {
    close.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = overflow;
    };
  }, []);

  const canShare = !!made && !!navigator.canShare?.({ files: [made.file] });
  const share = () => navigator.share({ files: [made!.file] }).catch((e: Error) => e.name !== 'AbortError' && setError('Couldn’t open sharing. Save it instead.'));

  return (
    <div class="settings-backdrop" onClick={onClose}>
      <div class="settings card gif-dialog" role="dialog" aria-modal="true" aria-label="Share as a GIF" onClick={(e) => e.stopPropagation()}>
        <header class="settings-head">
          <h2>Share as a GIF</h2>
          <button ref={close} type="button" class="btn btn-ghost icon" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div class="gif-body">
          {!isAll && (
            <div class="seg" role="radiogroup" aria-label="What to show">
              {[false, true].map((w) => (
                <button key={String(w)} type="button" role="radio" aria-checked={whole === w} class={whole === w ? 'on' : ''} onClick={() => setWhole(w)}>
                  {w ? 'Whole game' : best.star ? 'Best moment' : 'The ending'}
                </button>
              ))}
            </div>
          )}
          <div class="gif-preview">
            {made ? (
              <img src={made.image} alt="The game as an animation" />
            ) : (
              !error && (
                <div class="gif-making" role="status">
                  <span>Making your GIF…</span>
                  <div class="status-bar">
                    <div class="status-fill" style={{ width: `${progress * 100}%` }} />
                  </div>
                </div>
              )
            )}
          </div>
          {error && <p class="error">{error}</p>}
          <div class="gif-actions">
            {canShare && (
              <button type="button" class="btn btn-primary" onClick={share}>
                Share
              </button>
            )}
            {made && (
              <a class={`btn ${canShare ? '' : 'btn-primary'}`} href={made.url} download={made.file.name}>
                Save
              </a>
            )}
            {made && <span class="muted">{sizeText(made.file.size)}</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Makes an animation of the game, right here in the browser. */
export function ShareGif(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class={`btn ${props.class ?? ''}`} onClick={() => setOpen(true)}>
        Share GIF
      </button>
      {open && <GifDialog {...props} onClose={() => setOpen(false)} />}
    </>
  );
}
