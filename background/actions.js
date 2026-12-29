import {
  captureFromWindow,
  suggestPresetName,
  toWindowCreateParams,
  toWindowUpdateParams,
} from './preset-store.js';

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

// deps = { browser, store, notify }
export async function handleMenuClick(id, info, deps) {
  const notify = deps?.notify ?? ((m) => console.warn(m));
  try {
    const { browser, store } = deps;
    const currentWindowId = async () => info.windowId ?? (await browser.windows.getCurrent()).id;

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
      if (!safeUrl && (info.linkUrl || info.srcUrl))
        notify('URL scheme blocked — opened blank window.');
      await browser.windows.create(toWindowCreateParams(preset, safeUrl));
      return;
    }
    if (id.startsWith('mm-move-')) {
      // window presets; parents & mm-move-tab-* handled below
      const presetId = id.slice('mm-move-'.length);
      if (!presetId || presetId.startsWith('tab')) return; // inert parents
      const preset = await store.get(presetId);
      if (!preset) return notify('Preset not found — reconfigure it in MonitorMaster options.');
      await browser.windows.update(await currentWindowId(), toWindowUpdateParams(preset));
      return;
    }
    if (id.startsWith('mm-mtw-win-')) {
      await browser.tabs.move(info.tabId, {
        windowId: Number(id.slice('mm-mtw-win-'.length)),
        index: -1,
      });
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
      // Firefox idiom: moving to WINDOW_ID_NONE detaches the tab into a fresh
      // window carrying its real URL — no phantom blank tab, no jumbling.
      const moved = await browser.tabs.move(info.tabId, {
        windowId: browser.windows.WINDOW_ID_NONE,
        index: -1,
      });
      await browser.windows.update(moved.windowId, toWindowUpdateParams(preset));
      return;
    }
    // parent items (mm-win-root, mm-create, mm-move, mm-link, mm-move-tab,
    // mm-mtw-new, mm-tab-root, mm-link-root) never dispatch clicks.
  } catch (err) {
    notify(`MonitorMaster: ${err?.message ?? String(err)}`);
  }
}

// browser.commands.onCommand → move the focused window to the Nth preset.
// deps = { browser, store, notify }
export async function handleCommand(command, deps) {
  const notify = deps?.notify ?? ((m) => console.warn(m));
  try {
    const { browser, store } = deps;
    if (!/^preset-\d+$/.test(command)) return;
    const n = Number(command.slice('preset-'.length));
    const presets = await store.all();
    const preset = presets[n - 1];
    if (!preset) return notify(`No preset ${n} yet — add one in MonitorMaster options.`);
    const win = await browser.windows.getCurrent();
    await browser.windows.update(win.id, toWindowUpdateParams(preset));
  } catch (err) {
    notify(`MonitorMaster: ${err?.message ?? String(err)}`);
  }
}
