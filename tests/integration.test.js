import { describe, it, expect, vi } from 'vitest';
import { refreshMenus } from '../background/background-core.js';
import { PresetStore } from '../background/preset-store.js';
import { memoryStorage } from './fakes.js';

function fakeMenusApi() {
  const created = [];
  let removed = 0;
  return { created, get removed() { return removed; },
    removeAll: async () => { removed += 1; },
    create: (opts) => created.push(opts) };
}

const browser = {
  windows: { getAll: async () => [
    { id: 1, type: 'normal', title: 'W1' },
    { id: 2, type: 'normal', title: 'W2' },
  ] },
  tabs: {
    query: async ({ windowId }) => windowId === 1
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
  expect(ids).toEqual(expect.arrayContaining([
    'mm-win-root', `mm-create-${preset.id}`, 'mm-create-current',
    `mm-move-${preset.id}`, 'mm-link-root', 'mm-link', `mm-link-${preset.id}`,
    'mm-tab-root', 'mm-move-tab', 'mm-mtw-win-1', 'mm-mtw-win-2',
    'mm-mtw-tab-11', 'mm-mtw-tab-21', 'mm-mtw-new',
  ]));
  // contexts wired correctly
  expect(menus.created.find((c) => c.id === 'mm-win-root').contexts)
    .toEqual(['page', 'frame', 'action', 'tools_menu']);
  expect(menus.created.find((c) => c.id === 'mm-tab-root').contexts).toEqual(['tab']);
});
