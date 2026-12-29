import { buildWindowMenu, buildLinkMenu, buildTabMenu, createMenuTree } from './menus.js';

export const WINDOW_CONTEXTS = ['page', 'frame', 'action', 'tools_menu'];

let lastSignature = null;

export function _resetSignatureForTests() {
  lastSignature = null;
}

function getFlattenedTree(node, parentId = null) {
  const list = [];
  list.push({
    id: node.id,
    title: node.title,
    contexts: node.contexts ?? undefined,
    parentId: parentId ?? undefined,
  });
  for (const child of node.children ?? []) {
    list.push(...getFlattenedTree(child, node.id));
  }
  return list;
}

export async function snapshotWindowsAndTabs(browser) {
  const windows = await browser.windows.getAll();
  const tabsByWindow = {};
  for (const w of windows) tabsByWindow[w.id] = await browser.tabs.query({ windowId: w.id });
  return { windows, tabsByWindow };
}

export async function refreshMenus({ browser, store, menus }) {
  const presets = await store.all();
  const windowTree = buildWindowMenu({ presets, contexts: WINDOW_CONTEXTS });
  const linkTree = buildLinkMenu({ presets });
  const { windows, tabsByWindow } = await snapshotWindowsAndTabs(browser);
  const tabTree = buildTabMenu({
    windows, tabsByWindow, presets, sourceWindowId: null, sourceTabId: null,
  });

  const flatWindow = getFlattenedTree(windowTree);
  const flatLink = getFlattenedTree(linkTree);
  const flatTab = getFlattenedTree(tabTree);
  const flattened = [...flatWindow, ...flatLink, ...flatTab];
  const signature = JSON.stringify(flattened);

  if (signature === lastSignature) {
    return;
  }

  await menus.removeAll();
  createMenuTree(menus, windowTree);
  createMenuTree(menus, linkTree);
  createMenuTree(menus, tabTree);
  lastSignature = signature;
}
