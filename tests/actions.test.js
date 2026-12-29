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
  const p = await store.save({ name: 'P1', left: 100, top: 50, width: 800, height: 600 });
  return p.id;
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
    const id = await withPreset(store);
    await handleMenuClick(`mm-link-${id}`, { menuItemId: `mm-link-${id}`, linkUrl: 'https://test.com' }, d);
    expect(browser.calls.created).toHaveLength(1);
    expect(browser.calls.created[0]).toMatchObject({ url: 'https://test.com', left: 100, top: 50, width: 800, height: 600 });
  });

  it('mm-create-current captures current window to new preset', async () => {
    const { deps: d, browser, store } = deps();
    await handleMenuClick('mm-create-current', {}, d);
    const presets = await store.all();
    expect(presets).toHaveLength(1);
    expect(presets[0]).toMatchObject({ left: 0, top: 0, width: 1280, height: 1024 });
  });

  it('mm-mtw-win-<presetId> moves window to preset', async () => {
    const { deps: d, browser, store } = deps({
      browser: fakeBrowser({ windows: [{ id: 1, focused: true }] })
    });
    const id = await withPreset(store);
    // Mimic the context info passed by browser action click
    await handleMenuClick(`mm-mtw-win-${id}`, { menuItemId: `mm-mtw-win-${id}`, windowId: 1 }, d);
    expect(browser.calls.updated).toHaveLength(1);
    expect(browser.calls.updated[0]).toMatchObject({ windowId: 1, params: { left: 100, top: 50, width: 800, height: 600 } });
  });
});
