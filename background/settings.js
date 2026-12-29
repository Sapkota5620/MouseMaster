export const SETTINGS_KEY = '***';

export const DEFAULT_SETTINGS = { theme: 'auto' }; // 'auto' | 'light' | 'dark'

export function normalizeSettings(s) {
  const theme = ['auto', 'light', 'dark'].includes(s?.theme) ? s.theme : 'auto';
  return { ...DEFAULT_SETTINGS, ...s, theme };
}

export async function loadSettings(storageArea) {
  const data = await storageArea.get([SETTINGS_KEY]);
  return normalizeSettings(data[SETTINGS_KEY]);
}

export async function saveSettings(storageArea, patch) {
  const next = normalizeSettings({ ...(await loadSettings(storageArea)), ...patch });
  await storageArea.set({ [SETTINGS_KEY]: next });
  return next;
}
