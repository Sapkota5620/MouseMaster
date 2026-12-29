import { describe, it, expect } from 'vitest';
import { loadSettings, saveSettings, normalizeSettings } from '../background/settings.js';
import { resolveTheme } from '../shared/theme.js';
import { memoryStorage } from './fakes.js';

describe('settings', () => {
  it('defaults to auto theme', async () => {
    expect(await loadSettings(memoryStorage())).toEqual({ theme: 'auto' });
  });
  it('persists and merges patches', async () => {
    const area = memoryStorage();
    await saveSettings(area, { theme: 'dark' });
    expect((await loadSettings(area)).theme).toBe('dark');
    await saveSettings(area, {}); // must not clobber
    expect((await loadSettings(area)).theme).toBe('dark');
  });
  it('normalize rejects invalid themes', () => {
    expect(normalizeSettings({ theme: 'chartreuse' }).theme).toBe('auto');
  });
});

describe('resolveTheme', () => {
  it('explicit pref wins over system', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
  it('auto follows system', () => {
    expect(resolveTheme('auto', true)).toBe('dark');
    expect(resolveTheme('auto', false)).toBe('light');
  });
});
