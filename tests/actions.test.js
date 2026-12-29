import { describe, it, expect, vi } from 'vitest';
import { handleMenuClick, sanitizeUrl, handleCommand } from '../background/actions.js';
import { PresetStore } from '../background/preset-store.js';
import { memoryStorage, fakeBrowser } from './fakes.js';

function deps(over = {}) {
  const browser =
    over.browser ??
    fakeBrowser({
      windows: [{ id: 1, left: 0, top: 0, width: 1280, height: 1024, focused: true }],
      tabs: [
        { id: 55, windowId: 2, index: 2 },
        { id: 42, windowId: 1, index: 0 },
      ],
    });
  const store = over.store ?? new PresetStore(memoryStorage());
  const notify = over.notify ?? vi.fn();
  return { deps: { browser, store, notify }, browser, store, notify };
}

async function withPreset(store) {
  return store.save({ name: 'P1', left: 100, top: 50, width: 800, height: 600 });
}

describe('sanitizeUrl', () => {
  it('allows http/https/about:blank and blocks the rest', () => {
    expect(sanitizeUrl('https://a.b/c')).toBe('https://a.b/c');
    expect(sanitizeUrl('about:blank')).toBe('about:blank');
    expect(sanitizeUrl('chrome://browser/content/browser.xhtml')).toBe('');
    expect(sanitizeUrl('javascript:alert(1)')).toBe('');
    expect(sanitizeUrl('not a url')).toBe('');
  });
});

describe('handleMenuClick routing', () => {
  it('mm-link-<preset> opens link at preset position', async () => {
    const { deps: d, browser, store } = deps();
    const p = await withPreset(store);
    await handleMenuClick(`mm-link-${p.id}`, { linkUrl: 'https://x.example' }, d);
    expect(browser.calls.created).toEqual([
      { url: 'https://x.example', type: 'normal', left: 100, top: 50, width: 800, height: 600 },
    ]);
  });
  it('blocked link scheme falls back to blank window and notifies', async () => {
    const { deps: d, browser, notify } = deps();
    const p = await withPreset(d.store); // Fixed brief's store(d) typo
    await handleMenuClick(`mm-link-${p.id}`, { linkUrl: 'javascript:alert(1)' }, d);
    expect(browser.calls.created[0].url).toBeUndefined();
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('blocked'));
  });
  it('mm-create-<preset> spawns positioned blank window', async () => {
    const { deps: d, browser, store } = deps();
    const p = await withPreset(store);
    await handleMenuClick(`mm-create-${p.id}`, {}, d);
    expect(browser.calls.created[0]).toMatchObject({ left: 100, top: 50 });
    expect(browser.calls.created[0].url).toBeUndefined();
  });
  it('mm-create-current captures focused window, stores preset, spawns clone', async () => {
    const { deps: d, browser, store } = deps();
    await handleMenuClick('mm-create-current', {}, d);
    const saved = await store.all();
    expect(saved[0]).toMatchObject({
      left: 0,
      top: 0,
      width: 1280,
      height: 1024,
      offset: { x: 0, y: 0 },
    });
    expect(browser.calls.created[0]).toMatchObject({ left: 0, top: 0 });
  });
  it('mm-move-<preset> updates current window geometry', async () => {
    const { deps: d, browser, store } = deps();
    const p = await withPreset(store);
    await handleMenuClick(`mm-move-${p.id}`, { windowId: 1 }, d);
    expect(browser.calls.updated[0]).toEqual({
      windowId: 1,
      params: { left: 100, top: 50, width: 800, height: 600 },
    });
  });
  it('mm-mtw-win-<id> appends clicked tab to window', async () => {
    const { deps: d, browser } = deps();
    await handleMenuClick('mm-mtw-win-7', { tabId: 42 }, d);
    expect(browser.calls.moved[0]).toEqual({ tabId: 42, windowId: 7, index: -1 });
  });
  it('mm-mtw-tab-<id> moves clicked tab to target index in target window', async () => {
    const { deps: d, browser } = deps();
    await handleMenuClick('mm-mtw-tab-55', { tabId: 42 }, d);
    expect(browser.calls.moved[0]).toEqual({ tabId: 42, windowId: 2, index: 2 });
  });
  it('mm-mtw-new-<preset> creates positioned window then moves tab into it', async () => {
    const { deps: d, browser, store } = deps();
    const p = await withPreset(store);
    await handleMenuClick(`mm-mtw-new-${p.id}`, { tabId: 42 }, d);
    // must use Firefox detach semantics, NOT windows.create (which adds a
    // phantom blank tab and jumbles the URL)
    expect(browser.calls.created).toHaveLength(0);
    expect(browser.calls.moved[0]).toMatchObject({ tabId: 42, windowId: -1, index: -1 });
    const newWindowId = browser.state.tabs.find((t) => t.id === 42).windowId;
    expect(newWindowId).toBeGreaterThan(0);
    expect(browser.calls.updated.at(-1)).toEqual({
      windowId: newWindowId,
      params: { left: 100, top: 50, width: 800, height: 600 },
    });
  });
  it('unknown ids and parent ids are inert', async () => {
    const { deps: d, browser } = deps();
    await handleMenuClick('mm-create', {}, d);
    await handleMenuClick('mm-move', {}, d);
    await handleMenuClick('mm-move-tab', {}, d);
    await handleMenuClick('bogus', {}, d);
    expect(browser.calls.created).toHaveLength(0);
    expect(browser.calls.moved).toHaveLength(0);
  });
  it('missing preset notifies and does nothing', async () => {
    const { deps: d, browser, notify } = deps();
    await handleMenuClick('mm-create-nope', {}, d);
    expect(browser.calls.created).toHaveLength(0);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('not found'));
  });
  it('API errors are caught and notified (stale window)', async () => {
    const { deps: d, notify } = deps();
    d.browser.tabs.move = async () => {
      throw new Error('No such window');
    };
    await handleMenuClick('mm-mtw-win-99', { tabId: 1 }, d);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('No such window'));
  });
  it('notifies on malformed or null deps', async () => {
    const notify = vi.fn();
    await handleMenuClick('mm-create-p1', {}, { notify });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('properties of undefined'));
  });
});

describe('handleCommand', () => {
  it('preset-N moves the current window to the Nth preset in order', async () => {
    const { deps: d, browser, store } = deps();
    await store.save({ name: 'A', left: 0, top: 0, width: 800, height: 600 });
    await store.save({ name: 'B', left: 1920, top: 0, width: 900, height: 700 });
    await handleCommand('preset-2', d);
    expect(browser.calls.updated.at(-1)).toEqual({
      windowId: 1,
      params: { left: 1920, top: 0, width: 900, height: 700 },
    });
  });
  it('missing preset notifies, does nothing', async () => {
    const { deps: d, browser, notify } = deps();
    await handleCommand('preset-3', d);
    expect(browser.calls.updated).toHaveLength(0);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('No preset 3'));
  });
  it('other commands (e.g. _execute_action) are inert here', async () => {
    const { deps: d, notify } = deps();
    await handleCommand('_execute_action', d);
    expect(notify).not.toHaveBeenCalled();
  });
});
