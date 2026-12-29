import { describe, it, expect } from 'vitest';
import { refreshMenus, _resetSignatureForTests } from '../background/background-core.js';
import { PresetStore } from '../background/preset-store.js';
import { memoryStorage } from './fakes.js';

function fakeMenusApi() {
  const created = [];
  let removed = 0;
  return {
    created,
    get removed() {
      return removed;
    },
    removeAll: async () => {
      removed += 1;
    },
    create: (opts) => created.push(opts),
  };
}

const browser = {
  windows: {
    getAll: async () => [
      { id: 1, type: 'normal', title: 'W1' },
      { id: 2, type: 'normal', title: 'W2' },
    ],
  },
  tabs: {
    query: async ({ windowId }) =>
      windowId === 1
        ? [{ id: 11, windowId: 1, title: 'T1', url: 'https://a.example', pinned: false }]
        : [{ id: 21, windowId: 2, title: 'T2', url: 'https://b.example', pinned: true }],
  },
};

it('rebuilds all three menu trees: window, link, tab', async () => {
  const store = new PresetStore(memoryStorage());
  await store.save({ name: 'P1', left: 0, top: 0, width: 800, height: 600 });
  const menus = fakeMenusApi();
  await refreshMenus({ browser, store, menus });
  expect(menus.removed).toBe(1);
  const ids = menus.created.map((c) => c.id);
  const [preset] = await store.all();
  expect(ids).toEqual(
    expect.arrayContaining([
      'mm-win-root',
      `mm-create-${preset.id}`,
      'mm-create-current',
      `mm-move-${preset.id}`,
      'mm-link-root',
      'mm-link',
      `mm-link-${preset.id}`,
      'mm-tab-root',
      'mm-move-tab',
      'mm-mtw-win-1',
      'mm-mtw-win-2',
      'mm-mtw-tab-11',
      'mm-mtw-tab-21',
      'mm-mtw-new',
    ]),
  );
  // contexts wired correctly
  expect(menus.created.find((c) => c.id === 'mm-win-root').contexts).toEqual([
    'page',
    'frame',
    'action',
    'tools_menu',
  ]);
  expect(menus.created.find((c) => c.id === 'mm-tab-root').contexts).toEqual(['tab']);
});

describe('menu rebuild storm signature gating', () => {
  it('does not rebuild if signature is identical, rebuilds when preset changes', async () => {
    _resetSignatureForTests();
    const store = new PresetStore(memoryStorage());
    await store.save({ name: 'P1', left: 0, top: 0, width: 800, height: 600 });
    const menus = fakeMenusApi();

    // First call creates
    await refreshMenus({ browser, store, menus });
    expect(menus.created).not.toHaveLength(0);
    expect(menus.removed).toBe(1);

    // Immediate second identical call
    await refreshMenus({ browser, store, menus });
    // menus.removed should still be 1 because removeAll is not called
    expect(menus.removed).toBe(1);

    // After a preset change (e.g. adding another preset)
    await store.save({ name: 'P2', left: 100, top: 100, width: 800, height: 600 });
    await refreshMenus({ browser, store, menus });
    expect(menus.removed).toBe(2);
  });
});

import { seedDefaultsIfEmpty } from '../background/background-core.js';
import { memoryStorage as ms } from './fakes.js';
import { fakeBrowser as fb } from './fakes.js';

describe('seedDefaultsIfEmpty', () => {
  it('seeds 5 presets from window geometry on a fresh store', async () => {
    const store = new PresetStore(ms());
    const browser = fb({
      windows: [{ id: 1, left: 1920, top: 0, width: 1920, height: 1080, focused: true }],
    });
    const ids = await seedDefaultsIfEmpty({ browser, store });
    expect(ids).toHaveLength(5);
    const all = await store.all();
    expect(all[0]).toMatchObject({ name: 'Full', left: 1920, offset: { x: 1920, y: 0 } });
  });
  it('is a no-op when presets already exist', async () => {
    const store = new PresetStore(ms());
    await store.save({ name: 'Mine', left: 0, top: 0, width: 800, height: 600 });
    const browser = fb({ windows: [{ id: 1, left: 0, top: 0, width: 800, height: 600 }] });
    expect(await seedDefaultsIfEmpty({ browser, store })).toBeNull();
    expect(await store.all()).toHaveLength(1);
  });
  it('is a no-op when window geometry is unavailable', async () => {
    const store = new PresetStore(ms());
    const browser = { windows: { getCurrent: async () => ({ left: undefined }) } };
    expect(await seedDefaultsIfEmpty({ browser, store })).toBeNull();
  });
});
