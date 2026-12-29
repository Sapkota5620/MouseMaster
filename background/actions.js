import { toWindowCreateParams, toWindowUpdateParams, captureFromWindow } from './preset-store.js';

export const MANAGER_PATH = 'manager/manager.html';

export function sanitizeUrl(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    if (['http:', 'https:', 'about:'].includes(u.protocol)) return url;
  } catch (e) {}
  return '';
}

export async function openManager(browser) {
  const url = browser.runtime.getURL(MANAGER_PATH);
  const windows = await browser.windows.getAll();
  const existing = windows.find(w => w.tabs?.some(t => t.url === url));
  if (existing) {
    await browser.windows.update(existing.id, { focused: true });
  } else {
    await browser.windows.create({ url, type: 'normal' });
  }
}

export async function handleMenuClick(id, info, { browser, store, notify }) {
  if (id.startsWith('mm-link-')) {
    const presetId = id.replace('mm-link-', '');
    const preset = await store.get(presetId);
    if (preset) {
      await browser.windows.create(toWindowCreateParams(preset, sanitizeUrl(info.linkUrl)));
    }
  } else if (id === 'mm-create-current') {
    const win = await browser.windows.getCurrent();
    const preset = await store.save(captureFromWindow(win, 'New Preset'));
    notify('Preset created');
  } else if (id.startsWith('mm-mtw-win-')) {
    const presetId = id.replace('mm-mtw-win-', '');
    const preset = await store.get(presetId);
    if (preset) {
      await browser.windows.update(info.windowId, toWindowUpdateParams(preset));
    }
  }
}
