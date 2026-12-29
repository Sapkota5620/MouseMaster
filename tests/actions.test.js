import { describe, it, expect, vi } from 'vitest';
import { handleMenuClick, sanitizeUrl, openManager } from '../background/actions.js';
import { PresetStore } from '../background/preset-store.js';
import { memoryStorage, fakeBrowser } from './fakes.js';

function deps(over = {}) {
  const browser = over.browser ?? fakeBrowser({
    windows: [{ id: 1, left: 0, top: 0, width: 1280, height: 1024, focused: true }],
    tabs: [{ id: 55, windowId: 2, index: 2 }],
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
    expect(browser.calls.created[0].url).toBe('');
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('blocked'));
  });
  it('mm-create-<preset> spawns positioned blank window', async () => {
    const { deps: d, browser, store } = deps();
    const p = await withPreset(store);
    await handleMenuClick(`mm-create-${p.id}`, {}, d);
    expect(browser.calls.created[0]).toMatchObject({ url: '', left: 100, top: 50 });
  });
  it('mm-create-current captures focused window, stores preset, spawns clone', async () => {
    const { deps: d, browser, store } = deps();
    await handleMenuClick('mm-create-current', {}, d);
    const saved = await store.all();
    expect(saved[0]).toMatchObject({ left: 0, top: 0, width: 1280, height: 1024, offset: { x: 0, y: 0 } });
    expect(browser.calls.created[0]).toMatchObject({ left: 0, top: 0 });
  });
  it('mm-move-<preset> updates current window geometry', async () => {
    const { deps: d, browser, store } = deps();
    const p = await withPreset(store);
    await handleMenuClick(`mm-move-${p.id}`, { windowId: 1 }, d);
    expect(browser.calls.updated[0]).toEqual({
      windowId: 1, params: { left: 100, top: 50, width: 800, height: 600 },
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
    const created = browser.calls.created[0];
    expect(created).toMatchObject({ url: '', left: 100, top: 50 });
    expect(browser.calls.moved[0].windowId).toBeGreaterThan(0);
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
    d.browser.tabs.move = async () => { throw new Error('No such window'); };
    await handleMenuClick('mm-mtw-win-99', { tabId: 1 }, d);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('No such window'));
  });
  it('mm-open-manager opens manager window', async () => {
    const { deps: d, browser } = deps();
    await handleMenuClick('mm-open-manager', {}, d);
    expect(browser.calls.created[0].url).toContain('manager/manager.html');
  });
  it('notifies on malformed or null deps', async () => {
    const notify = vi.fn();
    await handleMenuClick('mm-open-manager', {}, { notify });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('properties of undefined'));
  });
});

describe('openManager reuse', () => {
  it('second call focuses existing manager window instead of opening another', async () => {
    const browser = fakeBrowser({ windows: [{ id: 1, left: 0, top: 0, width: 800, height: 600, focused: true }] });
    await openManager(browser);
    const firstCreatedWindowId = browser.state.windows.at(-1).id;
    const created = browser.calls.created.length;
    await openManager(browser);
    expect(browser.calls.created).toHaveLength(created);
    expect(browser.calls.updated.at(-1)).toEqual({
      windowId: firstCreatedWindowId,
      params: { focused: true },
    });
  });
});
