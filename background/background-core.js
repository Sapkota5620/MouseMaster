import { buildWindowMenu, buildLinkMenu, buildTabMenu, createMenuTree } from './menus.js';

export const WINDOW_CONTEXTS = ['page', 'frame', 'action', 'tools_menu'];

export async function snapshotWindowsAndTabs(browser) {
  const windows = await browser.windows.getAll();
  const tabsByWindow = {};
  for (const w of windows) tabsByWindow[w.id] = await browser.tabs.query({ windowId: w.id });
  return { windows, tabsByWindow };
}

export async function refreshMenus({ browser, store, menus }) {
  await menus.removeAll();
  const presets = await store.all();
  createMenuTree(menus, buildWindowMenu({ presets, contexts: WINDOW_CONTEXTS }));
  createMenuTree(menus, buildLinkMenu({ presets }));
  const { windows, tabsByWindow } = await snapshotWindowsAndTabs(browser);
  createMenuTree(menus, buildTabMenu({
    windows, tabsByWindow, presets, sourceWindowId: null, sourceTabId: null,
  }));
}
