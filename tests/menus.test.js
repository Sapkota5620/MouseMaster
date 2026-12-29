import { describe, it, expect } from 'vitest';
import {
  buildWindowMenu,
  buildLinkMenu,
  buildTabMenu,
  createMenuTree,
  shorten,
} from '../background/menus.js';

const presets = [
  { id: 'p1', name: 'Monitor 1 — left', left: 0, top: 0, width: 960, height: 1040, offset: null },
  {
    id: 'p2',
    name: 'Monitor 2 — full',
    left: 1920,
    top: 0,
    width: 1920,
    height: 1080,
    offset: { x: 1920, y: 0 },
  },
];

describe('buildWindowMenu', () => {
  it('produces create/move subtree with correct ids and contexts', () => {
    const tree = buildWindowMenu({ presets, contexts: ['page', 'frame', 'action', 'tools_menu'] });
    expect(tree.contexts).toEqual(['page', 'frame', 'action', 'tools_menu']);
    const byId = Object.fromEntries(tree.children.map((c) => [c.id, c]));
    expect(byId['mm-create'].children.map((c) => c.id)).toEqual([
      'mm-create-p1',
      'mm-create-p2',
      'mm-create-current',
    ]);
    expect(byId['mm-move'].children.map((c) => c.title)).toEqual([
      'Monitor 1 — left',
      'Monitor 2 — full',
    ]);
  });
});

describe('buildLinkMenu', () => {
  it('lists one item per preset under mm-link', () => {
    const tree = buildLinkMenu({ presets });
    const link = tree.children.find((c) => c.id === 'mm-link');
    expect(link.children.map((c) => c.id)).toEqual(['mm-link-p1', 'mm-link-p2']);
  });
});

describe('buildTabMenu', () => {
  const windows = [
    { id: 1, type: 'normal', title: 'First window' },
    { id: 2, type: 'normal', title: '' },
    { id: 3, type: 'popup', title: 'popup' },
  ];
  const tabsByWindow = {
    1: [{ id: 11, windowId: 1, title: 'Tab A', pinned: false, url: 'https://a.example' }],
    2: [
      {
        id: 21,
        windowId: 2,
        title: 'Pinned Tab with a very long title that must be shortened beyond forty characters',
        pinned: true,
        url: 'https://b.example',
      },
      { id: 22, windowId: 2, title: 'Tab B2', pinned: false, url: 'https://c.example' },
    ],
    3: [],
  };
  it('skips source window, non-normal windows, and the source tab', () => {
    const tree = buildTabMenu({
      windows,
      tabsByWindow,
      presets,
      sourceWindowId: 2,
      sourceTabId: 22,
    });
    const move = tree.children.find((c) => c.id === 'mm-move-tab');
    const winIds = move.children.filter((c) => c.id.startsWith('mm-mtw-win-')).map((c) => c.id);
    expect(winIds).toEqual(['mm-mtw-win-1']);
    const w1 = move.children.find((c) => c.id === 'mm-mtw-win-1');
    expect(w1.children.map((c) => c.id)).toEqual(['mm-mtw-tab-11']);
    expect(w1.title).toContain('First window');
  });
  it('falls back to URL host when title empty, marks pinned tabs, adds New Window presets', () => {
    const tree = buildTabMenu({
      windows,
      tabsByWindow,
      presets,
      sourceWindowId: 1,
      sourceTabId: 11,
    });
    const move = tree.children.find((c) => c.id === 'mm-move-tab');
    const w2 = move.children.find((c) => c.id === 'mm-mtw-win-2');
    expect(w2.title).toContain('example');
    expect(w2.children.find((c) => c.id === 'mm-mtw-tab-21').title).toMatch(/^\[pin\] /);
    const newNode = move.children.find((c) => c.id === 'mm-mtw-new');
    expect(newNode.children.map((c) => c.id)).toEqual(['mm-mtw-new-p1', 'mm-mtw-new-p2']);
  });
  it('falls back to full URL (about:blank) when host is empty', () => {
    const windowsBlank = [{ id: 4, type: 'normal', title: '' }];
    const tabsBlank = {
      4: [{ id: 41, windowId: 4, title: '', pinned: false, url: 'about:blank' }],
    };
    const tree = buildTabMenu({
      windows: windowsBlank,
      tabsByWindow: tabsBlank,
      presets,
      sourceWindowId: 1,
      sourceTabId: 11,
    });
    const move = tree.children.find((c) => c.id === 'mm-move-tab');
    const w4 = move.children.find((c) => c.id === 'mm-mtw-win-4');
    expect(w4.title).toBe('about:blank');
  });
});

describe('createMenuTree', () => {
  it('calls menus.create depth-first with parentId wiring', () => {
    const calls = [];
    const api = { create: (opts) => calls.push(opts) };
    createMenuTree(api, {
      id: 'root',
      title: 'R',
      contexts: ['page'],
      children: [
        { id: 'a', title: 'A', children: [{ id: 'a1', title: 'A1' }] },
        { id: 'b', title: 'B' },
      ],
    });
    expect(calls).toEqual([
      { id: 'root', title: 'R', contexts: ['page'], parentId: undefined },
      { id: 'a', title: 'A', contexts: undefined, parentId: 'root' },
      { id: 'a1', title: 'A1', contexts: undefined, parentId: 'a' },
      { id: 'b', title: 'B', contexts: undefined, parentId: 'root' },
    ]);
  });
});

describe('createMenuTree', () => {
  it('falls back to universal contexts when a version rejects newer context strings', () => {
    const calls = [];
    const api = {
      create: (opts) => {
        calls.push(opts);
        if ((opts.contexts ?? []).some((c) => c === 'action' || c === 'tools_menu')) {
          throw new TypeError('unsupported context');
        }
      },
    };
    createMenuTree(api, {
      id: 'root',
      title: 'R',
      contexts: ['page', 'action', 'tools_menu'],
      children: [{ id: 'a', title: 'A' }],
    });
    expect(calls[0].contexts).toEqual(['page', 'action', 'tools_menu']); // failed attempt
    expect(calls[1]).toMatchObject({ id: 'root', contexts: ['page'] }); // fallback
    expect(calls[2]).toMatchObject({ id: 'a', parentId: 'root' }); // children still wired
  });
  it('rethrows when no universal context is available to fall back to', () => {
    const api = {
      create: () => {
        throw new TypeError('unsupported');
      },
    };
    expect(() => createMenuTree(api, { id: 'r', title: 'R', contexts: ['tab'] })).toThrow();
  });
});

describe('shorten', () => {
  it('truncates with ellipsis at max length', () => {
    const s = shorten('x'.repeat(60), 42);
    expect(s).toHaveLength(42);
    expect(s.endsWith('…')).toBe(true);
  });
  it('returns fallback for empty input', () => {
    expect(shorten('')).toBe('(untitled)');
  });
});
