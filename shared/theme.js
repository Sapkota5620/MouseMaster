// Light/dark/system theming shared by the popup and options pages.
// Resolution order: explicit user pref ('light'/'dark') wins; 'auto'
// follows the OS via prefers-color-scheme and live-updates.

const mq = globalThis.matchMedia?.('(prefers-color-scheme: dark)');

export function resolveTheme(pref, systemDark) {
  if (pref === 'light' || pref === 'dark') return pref;
  return systemDark ? 'dark' : 'light';
}

export function applyTheme(pref, root = document.documentElement) {
  root.dataset.theme = resolveTheme(pref, !!mq?.matches);
}

// Returns an unsubscribe function for pref changes + OS flips while 'auto'.
export function watchTheme(getPref, root = document.documentElement) {
  const update = () => applyTheme(getPref(), root);
  update();
  mq?.addEventListener?.('change', update);
  return () => mq?.removeEventListener?.('change', update);
}
