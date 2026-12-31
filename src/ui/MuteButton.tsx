import { setBoardPrefs, useBoardPrefs } from './boardPrefs';

export function MuteButton() {
  const { sounds } = useBoardPrefs();
  const label = sounds ? 'Turn sounds off' : 'Turn sounds on';
  return (
    <button type="button" class="btn icon btn-ghost" onClick={() => setBoardPrefs({ sounds: !sounds })} title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" class="stroke" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
        {sounds ? <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" /> : <path d="M16 9.5l5 5M21 9.5l-5 5" />}
      </svg>
    </button>
  );
}
