import {
  captureFromWindow, suggestPresetName,
  toWindowCreateParams, toWindowUpdateParams,
} from './preset-store.js';

export const MANAGER_PATH = 'manager/manager.html';
const ALLOWED_URL_PROTOCOLS = new Set(['http:', 'https:', 'file:', 'blob:']);

export function sanitizeUrl(url) {
  if (url === 'about:blank') return url;
  try {
    const u = new URL(url);
    return ALLOWED_URL_PROTOCOLS.has(u.protocol) ? url : '';
  } catch {
    return '';
  }
}

let managerWindowId = null;

export async function openManager(browser) {
  if (managerWindowId !== null) {
    try {
      await browser.windows.get(managerWindowId);
      await browser.windows.update(managerWindowId, { focused: true });
      return;
    } catch {
      managerWindowId = null; // window closed since we last saw it
    }
  }
  const focused = await browser.windows.getCurrent();
  const created = await browser.windows.create({
    url: browser.runtime.getURL(MANAGER_PATH),
    type: 'normal',
    left: (focused.left ?? 0) + 80,
    top: (focused.top ?? 0) + 80,
    width: 900,
    height: 640,
  });
  managerWindowId = created.id;
}

// deps = { browser, store, notify }
export async function handleMenuClick(id, info, deps) {
  const { browser, store } = deps;
  const notify = deps.notify ?? ((m) => console.warn(m));
  try {
    const currentWindowId = async () =>
      info.windowId ?? (await browser.windows.getCurrent()).id;

    if (id === 'mm-open-manager') return openManager(browser);

    if (id === 'mm-create-current') {
      const win = await browser.windows.getCurrent();
      const preset = await store.save(
        captureFromWindow(win, suggestPresetName((await store.all()).length, win)),
      );
      await browser.windows.create(toWindowCreateParams(preset));
      return;
    }
    if (id.startsWith('mm-create-')) {
      const preset = await store.get(id.slice('mm-create-'.length));
      if (!preset) return notify('Preset not found — reconfigure it in MonitorMaster options.');
      await browser.windows.create(toWindowCreateParams(preset));
      return;
    }
    if (id.startsWith('mm-link-')) {
      const preset = await store.get(id.slice('mm-link-'.length));
      if (!preset) return notify('Preset not found — reconfigure it in MonitorMaster options.');
      const safeUrl = sanitizeUrl(info.linkUrl ?? info.srcUrl ?? '');
      if (!safeUrl && info.linkUrl) notify('URL scheme blocked — opened blank window.');
      await browser.windows.create({ ...toWindowCreateParams(preset), url: safeUrl });
      return;
    }
    if (id.startsWith('mm-move-')) { // window presets; parents & mm-move-tab-* handled below
      const presetId = id.slice('mm-move-'.length);
      if (!presetId || presetId.startsWith('tab')) return; // inert parents
      const preset = await store.get(presetId);
      if (!preset) return notify('Preset not found — reconfigure it in MonitorMaster options.');
      await browser.windows.update(await currentWindowId(), toWindowUpdateParams(preset));
      return;
    }
    if (id.startsWith('mm-mtw-win-')) {
      await browser.tabs.move(info.tabId, { windowId: Number(id.slice('mm-mtw-win-'.length)), index: -1 });
      return;
    }
    if (id.startsWith('mm-mtw-tab-')) {
      const target = await browser.tabs.get(Number(id.slice('mm-mtw-tab-'.length)));
      await browser.tabs.move(info.tabId, { windowId: target.windowId, index: target.index });
      return;
    }
    if (id.startsWith('mm-mtw-new-')) {
      const preset = await store.get(id.slice('mm-mtw-new-'.length));
      if (!preset) return notify('Preset not found — reconfigure it in MonitorMaster options.');
      const created = await browser.windows.create(toWindowCreateParams(preset));
      await browser.tabs.move(info.tabId, { windowId: created.id, index: -1 });
      return;
    }
    // parent items (mm-win-root, mm-create, mm-move, mm-link, mm-move-tab,
    // mm-mtw-new, mm-tab-root, mm-link-root) never dispatch clicks.
  } catch (err) {
    notify(`MonitorMaster: ${err?.message ?? String(err)}`);
  }
}
