import { useEffect, useState } from 'preact/hooks';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers, or a page without permission.
    const box = document.createElement('textarea');
    box.value = text;
    box.style.cssText = 'position:fixed;opacity:0';
    document.body.append(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok;
  }
}

/** Puts the game on the clipboard as PGN, which any chess site or app can read. */
export function CopyGame({ pgn, disabled, class: cls = '' }: { pgn: () => string; disabled?: boolean; class?: string }) {
  const [said, setSaid] = useState<string | null>(null);
  useEffect(() => {
    if (!said) return;
    const timer = setTimeout(() => setSaid(null), 1800);
    return () => clearTimeout(timer);
  }, [said]);
  return (
    <button type="button" class={`btn ${cls}`} disabled={disabled} title="Copy the moves (PGN)" aria-live="polite" onClick={async () => setSaid((await copy(pgn())) ? 'Copied ✓' : 'Couldn’t copy')}>
      {said ?? 'Copy game'}
    </button>
  );
}
