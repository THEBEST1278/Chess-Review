import type { HomeTab } from './Home';

const TABS: [HomeTab, string, string][] = [
  ['home', 'Home', 'M4 11.2 12 4.5l8 6.700V19a1.5 1.5 0 0 1-1.5 1.500H15v-5.500H9v5.500H5.500A1.5 1.5 0 0 1 4 19z'],
  ['play', 'Play', 'M12 3.500a3.3 3.3 0 0 1 2.3 5.700h1.700v2h-2.200c.3 3 1.2 4.8 3.2 6.800v2.500H7V18c2-2 2.9-3.8 3.2-6.800H8v-2h1.700A3.3 3.3 0 0 1 12 3.500z'],
  ['train', 'Train', 'M12 3.500a8.5 8.5 0 1 0 8.5 8.500M12 7.800a4.2 4.2 0 1 0 4.2 4.200M12 12l7.5-7.500M16.5 4.500v3h3'],
  ['games', 'Games', 'M4.5 5.500h15v13h-15zM4.5 12h15M12 5.500v13'],
  ['stats', 'Stats', 'M5 20v-7M12 20V4.500M19 20v-10.5'],
];

/** At the bottom of a phone's screen, at the side on anything wider. */
export function Nav({ tab, onTab, onApp, appLabel }: { tab: HomeTab; onTab: (t: HomeTab) => void; onApp: () => void; appLabel: string }) {
  return (
    <nav class="tabs" aria-label="Main">
      {TABS.map(([id, label, path]) => (
        <button key={id} type="button" class={tab === id ? 'on' : ''} aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>
          <span class="tab-icon">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={path} />
            </svg>
          </span>
          {label}
        </button>
      ))}
      <button type="button" class="tab-app" onClick={onApp}>
        {appLabel}
      </button>
    </nav>
  );
}
