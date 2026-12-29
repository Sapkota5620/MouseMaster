import { it, expect } from 'vitest';
import { buildModel } from '../manager/model.js';

const windows = [
  { id: 1, type: 'normal', title: 'W1', left: 0, top: 0, width: 1280, height: 1024, focused: true },
  { id: 2, type: 'normal', title: 'W2', left: 1280, top: 0, width: 1280, height: 1024 },
  { id: 3, type: 'popup', title: 'ignore me', left: 0, top: 0, width: 400, height: 300 },
];
const tabsByWindow = {
  1: [
    {
      id: 11,
      windowId: 1,
      index: 0,
      title: 'Pinned',
      url: 'https://p.example',
      pinned: true,
      active: false,
      favIconUrl: 'https://p.example/favicon.ico',
    },
    {
      id: 12,
      windowId: 1,
      index: 1,
      title: 'Active here',
      url: 'https://a.example',
      pinned: false,
      active: true,
      favIconUrl: 'https://a.example/favicon.ico',
    },
  ],
  2: [
    {
      id: 21,
      windowId: 2,
      index: 0,
      title: '',
      url: 'https://b.example',
      pinned: false,
      active: true,
      favIconUrl: 'chrome://favicon/b',
    },
  ],
  3: [],
};

it('excludes non-normal windows and summarizes each window', () => {
  const m = buildModel(windows, tabsByWindow);
  expect(m.map((w) => w.id)).toEqual([1, 2]);
  expect(m[0]).toMatchObject({ title: 'W1', tabCount: 2, left: 0 });
  expect(m[0].activeTab.title).toBe('Active here');
});
it('falls back to URL for untitled tabs and carries tab details', () => {
  const m = buildModel(windows, tabsByWindow);
  expect(m[1].tabs[0].label).toBe('b.example');
  expect(m[0].tabs[0]).toMatchObject({ pinned: true, label: 'Pinned' });
});
it('marks the focused window and exposes http(s) favicons only', () => {
  const m = buildModel(windows, tabsByWindow);
  expect(m[0].focused).toBe(true);
  expect(m[1].focused).toBe(false);
  expect(m[0].tabs[0].fav).toBe('https://p.example/favicon.ico');
  expect(m[1].tabs[0].fav).toBe(''); // window 2 tab has no favIconUrl
});
it('activeTab carries a fav so the window header can show the active tab icon', () => {
  const m = buildModel(windows, tabsByWindow);
  // window 1 active tab is the non-pinned one (no favIconUrl) -> fav ''
  expect(m[0].activeTab.label).toBe('Active here');
  expect(m[0].activeTab.fav).toBe('https://a.example/favicon.ico');
});
it('falls back to full URL or (empty) for blank or untitled about:blank tabs', () => {
  const windowsBlank = [
    { id: 4, type: 'normal', title: '', left: 0, top: 0, width: 800, height: 600 },
  ];
  const tabsBlank = {
    4: [
      { id: 41, windowId: 4, index: 0, title: '', url: 'about:blank', pinned: false, active: true },
    ],
  };
  const m = buildModel(windowsBlank, tabsBlank);
  expect(m[0].tabs[0].label).toBe('about:blank');
});
