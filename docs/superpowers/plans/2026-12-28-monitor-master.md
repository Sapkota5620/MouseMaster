# MonitorMaster Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Firefox MV3 extension that spawns/moves windows at user-defined position presets, moves tabs across windows, and exposes all of it via context menus plus options and manager UIs.

**Architecture:** Vanilla-JS ES-module WebExtension, no bundler. A thin background event page wires the Context Menus API to three pure, unit-tested modules (`preset-store`, `menus`, `actions`). Two extension pages (`options/`, `manager/`) share the store module. All browser-API side effects are injected as a `browser` object so tests run under Vitest with fakes.

**Tech Stack:** Firefox WebExtensions (MV3), Vitest, web-ext.

**Spec:** `docs/superpowers/specs/2026-12-28-monitor-master-design.md`

## Global Constraints

- Manifest V3; `browser_specific_settings.gecko.id` = `monitor-master@local.dev`, `strict_min_version` = `"128.0"`.
- Permissions exactly: `tabs`, `storage`, `contextMenus`, `notifications`. No host permissions, no content scripts.
- Vanilla JS + ES modules only (`"type": "module"`); no bundler, no UI framework.
- Tests: Vitest (`npm test`). Lint/run: `web-ext` (`npm run lint`, `npm start`).
- Preset coordinates are browser units (same as `windows` API); v1 applies presets **absolute**; `offset` is stored metadata (badge/preview), never modifies coordinates.
- Menu IDs are load-bearing (the click router parses them). Prefixes: `mm-link-`, `mm-create-`, `mm-create-current`, `mm-move-` (window presets, distinct from `mm-move-tab-*`), `mm-mtw-win-`, `mm-mtw-tab-`, `mm-mtw-new-`, `mm-open-manager`.
- Commit after every task with conventional-commit messages.

---

### Task 1: Project scaffold (manifest, package, icons)

**Files:**

- Create: `package.json`, `.gitignore`, `manifest.json`, `icons/icon.svg`, `vitest.config.js`

**Interfaces:**

- Consumes: nothing.
- Produces: npm scripts `test` / `lint` / `start`; directory layout the later tasks assume (`background/`, `options/`, `manager/`, `tests/`).

- [ ] **Step 1: Write the config files**

`package.json`:

```json
{
  "name": "monitor-master",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "lint": "web-ext lint",
    "start": "web-ext run --source-dir ."
  },
  "devDependencies": {
    "vitest": "^2.1.8",
    "web-ext": "^8.4.0"
  }
}
```

`.gitignore`:

```
node_modules/
web-ext-artifacts/
```

`manifest.json`:

```json
{
  "manifest_version": 3,
  "name": "MonitorMaster",
  "version": "0.1.0",
  "description": "Position presets, window/tab context menus and a window manager for multi-monitor productivity.",
  "browser_specific_settings": {
    "gecko": {
      "id": "monitor-master@local.dev",
      "strict_min_version": "128.0"
    }
  },
  "permissions": ["tabs", "storage", "contextMenus", "notifications"],
  "background": { "scripts": ["background/background.js"], "type": "module" },
  "action": { "default_title": "MonitorMaster — right-click for menu" },
  "options_ui": { "page": "options/options.html", "open_in_tab": true },
  "icons": { "48": "icons/icon.svg", "96": "icons/icon.svg" }
}
```

`vitest.config.js`:

```js
export default {
  test: { environment: 'node', include: ['tests/**/*.test.js'] },
};
```

`icons/icon.svg`:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <rect x="2" y="6" width="26" height="18" rx="2" fill="#0a84ff"/>
  <rect x="20" y="18" width="26" height="18" rx="2" fill="#12b0ff" stroke="#fff" stroke-width="2"/>
  <circle cx="33" cy="27" r="3" fill="#0a2c50"/>
</svg>
```

- [ ] **Step 2: Install dev dependencies**

Run: `npm install`
Expected: exit 0, `node_modules/` created.

- [ ] **Step 3: Temporary entry points so web-ext lint passes**

Create `background/background.js` (replaced in Task 5):

```js
// Temporary scaffold entry point. Replaced by Task 5.
console.log('MonitorMaster background loaded');
```

Create empty placeholder dirs with real files later; web-ext only needs files referenced by the manifest to exist, so also create `options/options.html`:

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>MonitorMaster Options</title>
  </head>
  <body>
    <p>Loading… (implemented in Task 6)</p>
  </body>
</html>
```

- [ ] **Step 4: Verify lint and test runner**

Run: `npx web-ext lint`
Expected: no errors (warnings about unnamed/unsigned build are acceptable).
Run: `npm test -- --passWithNoTests`
Expected: exit 0, "No test files found, exiting with code 0".

- [ ] **Step 5: Commit**

```bash
git add package.json .gitignore manifest.json vitest.config.js icons background/options
git commit -m "chore: scaffold MV3 extension (manifest, web-ext, vitest, icons)"
```

---

### Task 2: preset-store — pure preset logic + persistence

**Files:**

- Create: `background/preset-store.js`, `tests/fakes.js`, `tests/preset-store.test.js`

**Interfaces:**

- Consumes: nothing.
- Produces (imported by Tasks 3–8):
  - `validatePreset(p) -> { ok: boolean, errors: string[] }`
  - `normalizePreset(p) -> Preset` (assigns `id` via `makeId()`, rounds numbers)
  - `makeId() -> string`
  - `Preset = { id, name, left, top, width, height, offset: {x,y}|null }`
  - `captureFromWindow(win, name) -> Preset` (uses `win.left/top/width/height`, stores `offset`)
  - `suggestPresetName(count, win) -> string`
  - `toWindowCreateParams(preset, url='') -> {url,left,top,width,height,type:'normal'}`
  - `toWindowUpdateParams(preset) -> {left,top,width,height}`
  - `class PresetStore { constructor(storageArea); async all(); async get(id); async save(preset)->Preset; async remove(id)->Preset[] }`
  - test helper: `memoryStorage(init?)` in `tests/fakes.js`

- [ ] **Step 1: Write the failing tests**

`tests/fakes.js`:

```js
// Minimal in-memory clone of browser.storage.local.
export function memoryStorage(init = {}) {
  let data = structuredClone(init);
  return {
    async get(keys) {
      if (keys === undefined || keys === null) return structuredClone(data);
      const list =
        typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of list) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(obj) {
      for (const [k, v] of Object.entries(obj)) data[k] = structuredClone(v);
    },
    async remove(key) {
      delete data[key];
    },
    _dump: () => structuredClone(data),
  };
}
```

`tests/preset-store.test.js`:

```js
import { describe, it, expect } from 'vitest';
import {
  validatePreset,
  normalizePreset,
  captureFromWindow,
  toWindowCreateParams,
  toWindowUpdateParams,
  PresetStore,
  suggestPresetName,
} from '../background/preset-store.js';
import { memoryStorage } from './fakes.js';

describe('validatePreset', () => {
  it('accepts a full numeric preset', () => {
    expect(validatePreset({ name: 'A', left: 0, top: 0, width: 800, height: 600 }).ok).toBe(true);
  });
  it('accepts negative coordinates', () => {
    expect(validatePreset({ name: 'A', left: -1920, top: -100, width: 800, height: 600 }).ok).toBe(
      true,
    );
  });
  it('rejects missing name and non-finite coords', () => {
    const r = validatePreset({ name: ' ', left: NaN, top: 0, width: 800, height: 600 });
    expect(r.ok).toBe(false);
    expect(r.errors.join()).toContain('name');
    expect(r.errors.join()).toContain('left');
  });
  it('rejects tiny sizes', () => {
    expect(validatePreset({ name: 'A', left: 0, top: 0, width: 50, height: 600 }).ok).toBe(false);
  });
});

describe('normalizePreset', () => {
  it('rounds coordinates and assigns id/offset', () => {
    const p = normalizePreset({ name: ' A ', left: 1.4, top: 2.9, width: 100.5, height: 200.5 });
    expect(p).toMatchObject({ left: 1, top: 3, width: 101, height: 201, name: 'A', offset: null });
    expect(typeof p.id).toBe('string');
  });
});

describe('captureFromWindow', () => {
  it('stores offset equal to window origin', () => {
    const p = captureFromWindow({ left: 1920, top: 0, width: 1920, height: 1080 }, 'M2 full');
    expect(p).toMatchObject({
      name: 'M2 full',
      left: 1920,
      top: 0,
      width: 1920,
      height: 1080,
      offset: { x: 1920, y: 0 },
    });
  });
});

describe('suggestPresetName', () => {
  it('includes index and coordinates', () => {
    expect(suggestPresetName(2, { left: 100, top: 50 })).toBe('Position 3 — 100,50');
  });
});

describe('param converters', () => {
  const p = { id: 'x', name: 'n', left: 10, top: 20, width: 300, height: 400, offset: null };
  it('create params carry url and type', () => {
    expect(toWindowCreateParams(p, 'https://a.b')).toEqual({
      url: 'https://a.b',
      left: 10,
      top: 20,
      width: 300,
      height: 400,
      type: 'normal',
    });
  });
  it('update params exclude url/type', () => {
    expect(toWindowUpdateParams(p)).toEqual({ left: 10, top: 20, width: 300, height: 400 });
  });
});

describe('PresetStore', () => {
  it('saves, lists, gets and removes via storage', async () => {
    const store = new PresetStore(memoryStorage());
    const saved = await store.save({ name: 'P1', left: 0, top: 0, width: 800, height: 600 });
    await store.save({ name: 'P2', left: 1920, top: 0, width: 800, height: 600 });
    expect((await store.all()).map((p) => p.name)).toEqual(['P1', 'P2']);
    expect((await store.get(saved.id)).name).toBe('P1');
    await store.remove(saved.id);
    expect((await store.all()).map((p) => p.name)).toEqual(['P2']);
  });
  it('updating an existing id replaces in place', async () => {
    const store = new PresetStore(memoryStorage());
    const p = await store.save({ name: 'P', left: 0, top: 0, width: 800, height: 600 });
    await store.save({ ...p, name: 'P-renamed' });
    expect(await store.all()).toHaveLength(1);
    expect((await store.get(p.id)).name).toBe('P-renamed');
  });
  it('rejects invalid presets', async () => {
    const store = new PresetStore(memoryStorage());
    await expect(
      store.save({ name: '', left: 0, top: 0, width: 800, height: 600 }),
    ).rejects.toThrow(/Invalid preset/);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/preset-store.test.js`
Expected: FAIL — cannot find module `../background/preset-store.js`.

- [ ] **Step 3: Implement `background/preset-store.js`**

```js
export const PRESETS_KEY = '***';

export function makeId() {
  return `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function validatePreset(p) {
  const errors = [];
  if (typeof p?.name !== 'string' || !p.name.trim()) errors.push('name required');
  for (const k of ['left', 'top', 'width', 'height']) {
    if (!Number.isFinite(p?.[k])) errors.push(`${k} must be a number`);
  }
  if (Number.isFinite(p?.width) && p.width < 100) errors.push('width must be >= 100');
  if (Number.isFinite(p?.height) && p.height < 100) errors.push('height must be >= 100');
  return { ok: errors.length === 0, errors };
}

export function normalizePreset(p) {
  return {
    id: p.id || makeId(),
    name: String(p.name ?? '').trim(),
    left: Math.round(p.left),
    top: Math.round(p.top),
    width: Math.round(p.width),
    height: Math.round(p.height),
    offset: p.offset ?? null,
  };
}

export function captureFromWindow(win, name) {
  return normalizePreset({
    name,
    left: win.left,
    top: win.top,
    width: win.width,
    height: win.height,
    offset: { x: Math.round(win.left), y: Math.round(win.top) },
  });
}

export function suggestPresetName(count, win) {
  return `Position ${count + 1} — ${Math.round(win.left)},${Math.round(win.top)}`;
}

export function toWindowCreateParams(preset, url = '') {
  return {
    url,
    type: 'normal',
    left: preset.left,
    top: preset.top,
    width: preset.width,
    height: preset.height,
  };
}

export function toWindowUpdateParams(preset) {
  return { left: preset.left, top: preset.top, width: preset.width, height: preset.height };
}

export class PresetStore {
  constructor(storageArea) {
    this.area = storageArea;
  }
  async all() {
    const data = await this.area.get([PRESETS_KEY]);
    return data[PRESETS_KEY] ?? [];
  }
  async get(id) {
    return (await this.all()).find((p) => p.id === id) ?? null;
  }
  async save(preset) {
    const norm = normalizePreset(preset);
    const v = validatePreset(norm);
    if (!v.ok) throw new Error(`Invalid preset: ${v.errors.join('; ')}`);
    const list = await this.all();
    const i = list.findIndex((p) => p.id === norm.id);
    if (i === -1) list.push(norm);
    else list[i] = norm;
    await this.area.set({ [PRESETS_KEY]: list });
    return norm;
  }
  async remove(id) {
    const list = (await this.all()).filter((p) => p.id !== id);
    await this.area.set({ [PRESETS_KEY]: list });
    return list;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/preset-store.test.js`
Expected: all PASS (16 assertions).

- [ ] **Step 5: Commit**

```bash
git add background/preset-store.js tests/fakes.js tests/preset-store.test.js
git commit -m "feat: preset store with validation, capture and persistence"
```

---

### Task 3: menus — pure menu-tree builders

**Files:**

- Create: `background/menus.js`, `tests/menus.test.js`

**Interfaces:**

- Consumes: `Preset` shape from Task 2 (read-only).
- Produces:
  - `MenuItem = { id, title, contexts?: string[], children?: MenuItem[] }`
  - `buildWindowMenu({ presets, contexts }) -> MenuItem` — ids `mm-create`, `mm-create-<presetId>`, `mm-create-current`, `mm-move`, `mm-move-<presetId>`, `mm-open-manager`
  - `buildLinkMenu({ presets }) -> MenuItem` — ids `mm-link`, `mm-link-<presetId>`
  - `buildTabMenu({ windows, tabsByWindow, presets, sourceWindowId, sourceTabId }) -> MenuItem` — ids `mm-move-tab`, `mm-mtw-win-<windowId>`, `mm-mtw-tab-<tabId>`, `mm-mtw-new`, `mm-mtw-new-<presetId>`
  - `createMenuTree(menusApi, node, parentId = null) -> void` (recursive `menus.create` calls)
  - `shorten(str, max = 42) -> string`

- [ ] **Step 1: Write the failing tests**

`tests/menus.test.js`:

```js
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
  it('produces create/move/open-manager subtree with correct ids and contexts', () => {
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
    expect(byId['mm-open-manager'].title).toContain('Current Windows');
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/menus.test.js`
Expected: FAIL — module `../background/menus.js` not found.

- [ ] **Step 3: Implement `background/menus.js`**

```js
export function shorten(str, max = 42) {
  const s = String(str ?? '').trim();
  if (!s) return '(untitled)';
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

function hostLabel(url) {
  try {
    return new URL(url).host;
  } catch {
    return shorten(url, 24);
  }
}

export function buildWindowMenu({ presets, contexts }) {
  return {
    id: 'mm-win-root',
    title: 'MonitorMaster',
    contexts,
    children: [
      {
        id: 'mm-create',
        title: 'Create New Window',
        children: [
          ...presets.map((p) => ({ id: `mm-create-${p.id}`, title: p.name })),
          { id: 'mm-create-current', title: 'Use Current Position' },
        ],
      },
      {
        id: 'mm-move',
        title: 'Move Window to',
        children: presets.map((p) => ({ id: `mm-move-${p.id}`, title: p.name })),
      },
      { id: 'mm-open-manager', title: 'Current Windows…' },
    ],
  };
}

export function buildLinkMenu({ presets }) {
  return {
    id: 'mm-link-root',
    title: 'MonitorMaster',
    contexts: ['link'],
    children: [
      {
        id: 'mm-link',
        title: 'Open Link in New Window',
        children: presets.map((p) => ({ id: `mm-link-${p.id}`, title: p.name })),
      },
    ],
  };
}

export function buildTabMenu({ windows, tabsByWindow, presets, sourceWindowId, sourceTabId }) {
  const move = { id: 'mm-move-tab', title: 'Move Tab to Window', children: [] };
  for (const w of windows) {
    if (w.type !== 'normal' || w.id === sourceWindowId) continue;
    const label = shorten(w.title || '(browser window)', 30);
    const node = { id: `mm-mtw-win-${w.id}`, title: `Window ${w.id} — ${label}`, children: [] };
    for (const t of tabsByWindow[w.id] ?? []) {
      if (t.id === sourceTabId) continue;
      node.children.push({
        id: `mm-mtw-tab-${t.id}`,
        title: `${t.pinned ? '[pin] ' : ''}${shorten(t.title || hostLabel(t.url))}`,
      });
    }
    move.children.push(node);
  }
  move.children.push({
    id: 'mm-mtw-new',
    title: 'New Window at…',
    children: presets.map((p) => ({ id: `mm-mtw-new-${p.id}`, title: p.name })),
  });
  return {
    id: 'mm-tab-root',
    title: 'MonitorMaster',
    contexts: ['tab'],
    children: [move],
  };
}

export function createMenuTree(menusApi, node, parentId = null) {
  menusApi.create({
    id: node.id,
    title: node.title,
    contexts: node.contexts ?? undefined,
    parentId: parentId ?? undefined,
  });
  for (const child of node.children ?? []) createMenuTree(menusApi, child, node.id);
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/menus.test.js`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add background/menus.js tests/menus.test.js
git commit -m "feat: pure context-menu tree builders and recursive registration"
```

---

### Task 4: actions — click router + window/tab operations

**Files:**

- Create: `background/actions.js`, `tests/actions.test.js`
- Modify: `tests/fakes.js` (append `fakeBrowser`)

**Interfaces:**

- Consumes: `PresetStore`, `captureFromWindow`, `suggestPresetName`, `toWindowCreateParams`, `toWindowUpdateParams` (Task 2). Menu id prefixes (Task 3).
- Produces:
  - `sanitizeUrl(url) -> string` (`''` when not allowed)
  - `handleMenuClick(id, info, deps) -> Promise<void>` where `deps = { browser, store, notify(message) }`
  - `openManager(browser) -> Promise<void>` (left-click on toolbar button uses this too)
  - `MANAGER_PATH = 'manager/manager.html'`

- [ ] **Step 1: Write the failing tests**

Append to `tests/fakes.js`:

```js
// Minimal fake of the browser.* namespaces used by background/actions.js.
export function fakeBrowser({ windows = [], tabs = [], nextId = 100 } = {}) {
  const calls = { created: [], updated: [], moved: [], manager: null };
  let idSeq = nextId;
  const state = {
    windows: windows.map((w) => ({ type: 'normal', focused: false, ...w })),
    tabs: tabs.map((t) => ({ ...t })),
  };
  return {
    calls,
    state,
    windows: {
      async getCurrent() {
        return (
          state.windows.find((w) => w.focused) ??
          state.windows[0] ?? { id: 1, left: 0, top: 0, width: 1280, height: 1024 }
        );
      },
      async get(windowId) {
        const w = state.windows.find((x) => x.id === windowId);
        if (!w) throw new Error(`Window ${windowId} not found`);
        return w;
      },
      async create(params) {
        calls.created.push(params);
        const w = { id: ++idSeq, type: 'normal', ...params };
        state.windows.push(w);
        return w;
      },
      async update(windowId, params) {
        calls.updated.push({ windowId, params });
        return { id: windowId, ...params };
      },
    },
    tabs: {
      async move(tabId, props) {
        calls.moved.push({ tabId, ...props });
        return { id: tabId, ...props };
      },
      async get(tabId) {
        const t = state.tabs.find((x) => x.id === tabId);
        if (!t) throw new Error(`Tab ${tabId} not found`);
        return t;
      },
    },
    runtime: { getURL: (path) => `moz-extension://fake/${path}` },
  };
}
```

`tests/actions.test.js`:

```js
import { describe, it, expect, vi } from 'vitest';
import { handleMenuClick, sanitizeUrl, openManager } from '../background/actions.js';
import { PresetStore } from '../background/preset-store.js';
import { memoryStorage, fakeBrowser } from './fakes.js';

function deps(over = {}) {
  const browser =
    over.browser ??
    fakeBrowser({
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
    const p = await withPreset(store(d));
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
    d.browser.tabs.move = async () => {
      throw new Error('No such window');
    };
    await handleMenuClick('mm-mtw-win-99', { tabId: 1 }, d);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('No such window'));
  });
  it('mm-open-manager opens manager window', async () => {
    const { deps: d, browser } = deps();
    await handleMenuClick('mm-open-manager', {}, d);
    expect(browser.calls.created[0].url).toContain('manager/manager.html');
  });
});

describe('openManager reuse', () => {
  it('second call focuses existing manager window instead of opening another', async () => {
    const browser = fakeBrowser({
      windows: [{ id: 1, left: 0, top: 0, width: 800, height: 600, focused: true }],
    });
    await openManager(browser);
    const created = browser.calls.created.length;
    await openManager(browser);
    expect(browser.calls.created).toHaveLength(created);
    expect(browser.calls.updated.at(-1).params).toEqual({ focused: true });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/actions.test.js`
Expected: FAIL — module `../background/actions.js` not found.

- [ ] **Step 3: Implement `background/actions.js`**

```js
import {
  captureFromWindow,
  suggestPresetName,
  toWindowCreateParams,
  toWindowUpdateParams,
} from './preset-store.js';

export const MANAGER_PATH = 'manager/manager.html';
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

let managerWindowId = null;

export async function openManager(browser) {
  if (managerWindowId !== null) {
    try {
      await browser.windows.get(managerWindowId);
      await browser.windows.update(managerWindowId, { focused: true });
      return;
    } catch {
      managerWindowId = null; // window closed since we last saw it
    }
  }
  const focused = await browser.windows.getCurrent();
  const created = await browser.windows.create({
    url: browser.runtime.getURL(MANAGER_PATH),
    type: 'normal',
    left: (focused.left ?? 0) + 80,
    top: (focused.top ?? 0) + 80,
    width: 900,
    height: 640,
  });
  managerWindowId = created.id;
}

// deps = { browser, store, notify }
export async function handleMenuClick(id, info, deps) {
  const { browser, store } = deps;
  const notify = deps.notify ?? ((m) => console.warn(m));
  try {
    const currentWindowId = async () => info.windowId ?? (await browser.windows.getCurrent()).id;

    if (id === 'mm-open-manager') return openManager(browser);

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
      if (!safeUrl && info.linkUrl) notify('URL scheme blocked — opened blank window.');
      await browser.windows.create({ ...toWindowCreateParams(preset), url: safeUrl });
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
      const created = await browser.windows.create(toWindowCreateParams(preset));
      await browser.tabs.move(info.tabId, { windowId: created.id, index: -1 });
      return;
    }
    // parent items (mm-win-root, mm-create, mm-move, mm-link, mm-move-tab,
    // mm-mtw-new, mm-tab-root, mm-link-root) never dispatch clicks.
  } catch (err) {
    notify(`MonitorMaster: ${err?.message ?? String(err)}`);
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/actions.test.js`
Expected: all PASS. Then full suite: `npm test` — all PASS.

- [ ] **Step 5: Commit**

```bash
git add background/actions.js tests/actions.test.js tests/fakes.js
git commit -m "feat: menu click router with window/tab actions, manager launcher"
```

---

### Task 5: background wiring (menu rebuild + event glue)

**Files:**

- Create: `background/background.js` (replaces Task 1 placeholder), `tests/integration.test.js`
- (No new pure logic — glue only, so the test covers the rebuild pipeline with fakes.)

**Interfaces:**

- Consumes: everything from Tasks 2–4.
- Produces: working extension behavior; Task 6/7 (options, manager) rely only on storage keys.

- [ ] **Step 1: Write the failing integration test**

`tests/integration.test.js` — exercises `refreshMenus`, the function that glues store + snapshot + builders:

```js
import { describe, it, expect, vi } from 'vitest';
import { refreshMenus } from '../background/background-core.js';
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/integration.test.js`
Expected: FAIL — `../background/background-core.js` not found.

- [ ] **Step 3: Implement `background/background-core.js` (pure-ish glue, importable by tests)**

```js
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
  createMenuTree(
    menus,
    buildTabMenu({
      windows,
      tabsByWindow,
      presets,
      sourceWindowId: null,
      sourceTabId: null,
    }),
  );
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/integration.test.js`
Expected: PASS.

- [ ] **Step 5: Implement `background/background.js` (event-page glue, thin)**

```js
import { PresetStore } from './preset-store.js';
import { handleMenuClick, openManager } from './actions.js';
import { refreshMenus } from './background-core.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);

function notify(message) {
  browser.notifications.create({
    type: 'basic',
    iconUrl: browser.runtime.getURL('icons/icon.svg'),
    title: 'MonitorMaster',
    message,
  });
}

let debounce = null;
function scheduleRefresh() {
  clearTimeout(debounce);
  debounce = setTimeout(() => refreshMenus({ browser, store, menus: browser.menus }), 200);
}

for (const ev of [
  browser.tabs.onUpdated,
  browser.tabs.onCreated,
  browser.tabs.onRemoved,
  browser.tabs.onMoved,
  browser.tabs.onAttached,
  browser.tabs.onDetached,
  browser.tabs.onActivated,
  browser.windows.onCreated,
  browser.windows.onRemoved,
  browser.windows.onFocusChanged,
]) {
  ev.addListener(scheduleRefresh);
}

browser.menus.onClicked.addListener((info, tab) => {
  const id = info.menuItemId;
  // Guard: if the clicked tab is itself the menu target (menu slightly stale),
  // skip instead of moving onto itself.
  if (id.startsWith('mm-mtw-tab-') && tab && Number(id.slice('mm-mtw-tab-'.length)) === tab.id)
    return;
  handleMenuClick(id, { ...info, tabId: info.tabId ?? tab?.id }, { browser, store, notify });
});

browser.runtime.onStartup.addListener(scheduleRefresh);
browser.runtime.onInstalled.addListener(scheduleRefresh);
browser.action.onClicked.addListener(() => openManager(browser).catch((e) => notify(e.message)));

// Initial build; MV3 Firefox reloads this module on wake, so calling at
// top level is the documented pattern.
refreshMenus({ browser, store, menus: browser.menus }).catch((e) => notify(e.message));
```

- [ ] **Step 6: Run full test suite + lint**

Run: `npm test` → all PASS.
Run: `npx web-ext lint` → no errors.

- [ ] **Step 7: Manual smoke check**

Run: `npm start` (opens Firefox with temporary profile).
Verify: right-click a webpage → "MonitorMaster ▸ Create New Window ▸ (no presets yet, 'Use Current Position')"; the temp browser has one window so the tab menu shows only "New Window at…". Right-click the toolbar icon → same menu. Check `about:debugging` console for errors.

- [ ] **Step 8: Commit**

```bash
git add background/background.js background/background-core.js tests/integration.test.js
git commit -m "feat: background wiring — menu rebuild, click dispatch, notifications"
```

---

### Task 6: options page — preset management UI

**Files:**

- Create: `options/options.html`, `options/options.css`, `options/options.js`
- (Replaces the Task 1 placeholder `options/options.html`.)

**Interfaces:**

- Consumes: `PresetStore`, `captureFromWindow`, `suggestPresetName`, `validatePreset` (Task 2).
- Produces: nothing imported by later tasks; screen-map module (`options/map.js`) is created in Task 7 and imported here.

- [ ] **Step 1: Write `options/options.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>MonitorMaster Options</title>
    <link rel="stylesheet" href="options.css" />
  </head>
  <body>
    <main>
      <h1>Window Position Presets</h1>
      <section id="preview-section">
        <h2>Screen Map</h2>
        <canvas id="map" width="640" height="280"></canvas>
        <p class="hint">
          Bounding box inferred from saved presets — no system information is read. Click a
          rectangle to edit it.
        </p>
      </section>
      <section>
        <h2>Presets</h2>
        <ul id="preset-list" aria-label="Saved presets"></ul>
        <p id="empty-state" hidden>
          No presets yet. Create one below or use “Use Current Position” from the extension menu.
        </p>
        <form id="preset-form">
          <label>Name <input id="f-name" type="text" required /></label>
          <div class="grid">
            <label>Left <input id="f-left" type="number" /></label>
            <label>Top <input id="f-top" type="number" /></label>
            <label>Width <input id="f-width" type="number" min="100" /></label>
            <label>Height <input id="f-height" type="number" min="100" /></label>
          </div>
          <p class="hint" id="f-offset-note"></p>
          <div class="actions">
            <button type="button" id="btn-capture">Use current window position</button>
            <button type="submit" id="btn-save">Save preset</button>
            <button type="button" id="btn-new">New / clear</button>
            <button type="button" id="btn-delete" hidden>Delete</button>
          </div>
          <p id="form-error" class="error" role="alert"></p>
        </form>
      </section>
    </main>
    <script type="module" src="options.js"></script>
  </body>
</html>
```

`options/options.css`:

```css
:root {
  color-scheme: light dark;
  --accent: #0a84ff;
  --line: color-mix(in srgb, currentColor 20%, transparent);
}
body {
  font: 14px/1.5 system-ui;
  margin: 0;
}
main {
  max-width: 900px;
  margin: 0 auto;
  padding: 1.5rem;
}
h1 {
  font-size: 1.4rem;
}
h2 {
  font-size: 1.05rem;
  margin-top: 1.5rem;
}
canvas {
  width: 100%;
  height: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: canvastext;
  opacity: 0.95;
}
.hint {
  opacity: 0.65;
  font-size: 0.85rem;
}
#preset-list {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 0.5rem;
}
.preset {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 0.6rem 0.8rem;
}
.preset .coords {
  font-family: ui-monospace, monospace;
  opacity: 0.8;
}
.preset .offset {
  font-size: 0.75rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 0 0.5rem;
}
.preset button {
  margin-left: 0.25rem;
}
form {
  border-top: 1px solid var(--line);
  margin-top: 1rem;
  padding-top: 1rem;
}
label {
  display: inline-flex;
  flex-direction: column;
  gap: 0.2rem;
  margin-right: 0.75rem;
}
label input {
  width: 9rem;
}
.grid {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin: 0.75rem 0;
}
.actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.error {
  color: #d70022;
  min-height: 1.2em;
}
button {
  background: var(--accent);
  color: #fff;
  border: 0;
  border-radius: 6px;
  padding: 0.45rem 0.8rem;
  cursor: pointer;
}
button.secondary {
  background: transparent;
  color: inherit;
  border: 1px solid var(--line);
}
```

- [ ] **Step 2: Write `options/options.js`**

```js
import {
  PresetStore,
  captureFromWindow,
  suggestPresetName,
  validatePreset,
} from '../background/preset-store.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $ = (id) => document.getElementById(id);
let editingId = null;

function renderForm(p = null) {
  editingId = p?.id ?? null;
  $('f-name').value = p?.name ?? '';
  $('f-left').value = p?.left ?? '';
  $('f-top').value = p?.top ?? '';
  $('f-width').value = p?.width ?? '';
  $('f-height').value = p?.height ?? '';
  $('f-offset-note').textContent = p?.offset
    ? `Monitor offset captured: ${p.offset.x}, ${p.offset.y}`
    : '';
  $('btn-delete').hidden = !editingId;
}

async function renderList() {
  const presets = await store.all();
  $('empty-state').hidden = presets.length > 0;
  const ul = $('preset-list');
  ul.replaceChildren(
    ...presets.map((p) => {
      const li = document.createElement('li');
      li.className = 'preset';
      const title = document.createElement('strong');
      title.textContent = p.name;
      const coords = document.createElement('span');
      coords.className = 'coords';
      coords.textContent = `${p.left}, ${p.top} — ${p.width}×${p.height}`;
      const badge = document.createElement('span');
      badge.className = 'offset';
      badge.textContent = p.offset ? `offset ${p.offset.x},${p.offset.y}` : 'manual';
      const edit = document.createElement('button');
      edit.className = 'secondary';
      edit.textContent = 'Edit';
      edit.onclick = () => renderForm(p);
      li.append(title, coords, badge, edit);
      return li;
    }),
  );
  const { drawMap } = await import('./map.js'); // created in Task 7; guarded below
  drawMap?.(presets, $('map'), renderForm);
}

$('preset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('form-error').textContent = '';
  const draft = {
    id: editingId ?? undefined,
    name: $('f-name').value,
    left: Number($('f-left').value),
    top: Number($('f-top').value),
    width: Number($('f-width').value),
    height: Number($('f-height').value),
  };
  const v = validatePreset(draft);
  if (!v.ok) {
    $('form-error').textContent = v.errors.join(' · ');
    return;
  }
  // keep previous offset when editing a captured preset
  const prev = editingId ? await store.get(editingId) : null;
  draft.offset = prev?.offset ?? null;
  await store.save(draft);
  renderForm(null);
  await renderList();
});

$('btn-new').addEventListener('click', () => renderForm(null));

$('btn-delete').addEventListener('click', async () => {
  if (!editingId) return;
  await store.remove(editingId);
  renderForm(null);
  await renderList();
});

$('btn-capture').addEventListener('click', async () => {
  const win = await browser.windows.getCurrent();
  if (!Number.isFinite(win.left)) {
    $('form-error').textContent =
      'Firefox did not report a position for this window — cannot capture.';
    return;
  }
  const count = (await store.all()).length;
  renderForm({
    ...captureFromWindow(win, suggestPresetName(count, win)),
    id: editingId ?? undefined,
  });
});

await renderList();
```

- [ ] **Step 3: Manual verification with web-ext**

Run: `npm start`. Open extension Options.
Verify: create a manual preset (e.g. `0, 0, 1280, 1000`) → appears in list; "Use current window position" pre-fills the form with live coordinates → save → right-click a page → MonitorMaster ▸ Create New Window lists the preset → spawning works. Edit/Delete round-trip; invalid input (width 40) shows inline error. Reopen options after browser restart → presets persist.

- [ ] **Step 4: Commit**

```bash
git add options/
git commit -m "feat: options page with preset CRUD and current-position capture"
```

---

### Task 7: options screen-map preview

**Files:**

- Create: `options/map.js`, `tests/map.test.js`
- Modify: `options/options.html` (none needed — canvas already present), `options/options.js` (already imports `./map.js` dynamically)

**Interfaces:**

- Consumes: `Preset[]`.
- Produces:
  - `computeMapLayout(rects, canvasW, canvasH, pad = 16) -> { scale, offsetX, offsetY, boxes }` where `rects = [{id,left,top,width,height}]` and `boxes = [{id, x, y, w, h, preset}]` (canvas px)
  - `hitTest(boxes, canvasX, canvasY) -> box|null`
  - `drawMap(presets, canvas, onSelect) -> void` (side effects: draws, wires clicks)

- [ ] **Step 1: Write the failing tests**

`tests/map.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { computeMapLayout, hitTest } from '../options/map.js';

const rects = [
  { id: 'a', left: 0, top: 0, width: 1920, height: 1080 },
  { id: 'b', left: 1920, top: 200, width: 960, height: 1040 },
];

describe('computeMapLayout', () => {
  it('scales bounding box of all presets into the canvas with padding', () => {
    const l = computeMapLayout(rects, 640, 280);
    const totalW = 2880,
      totalH = 1280; // 1920+960 wide; 200+1040 tall
    expect(l.scale).toBeCloseTo(Math.min((640 - 32) / totalW, (280 - 32) / totalH));
    expect(l.boxes).toHaveLength(2);
    expect(l.boxes[0]).toMatchObject({ x: expect.any(Number), w: expect.any(Number) });
  });
  it('handles negative coordinates (monitor left of primary)', () => {
    const l = computeMapLayout(
      [{ id: 'c', left: -2560, top: -300, width: 2560, height: 1440 }],
      640,
      280,
    );
    expect(l.boxes[0].x).toBeGreaterThanOrEqual(0);
    expect(l.boxes[0].x + l.boxes[0].w).toBeLessThanOrEqual(640);
  });
  it('single tiny preset still maps inside canvas', () => {
    const l = computeMapLayout([{ id: 'd', left: 5, top: 5, width: 10, height: 10 }], 640, 280);
    expect(l.scale).toBeFinite();
    expect(l.boxes[0].w).toBeGreaterThan(0);
  });
});

describe('hitTest', () => {
  const box = { id: 'a', x: 10, y: 20, w: 100, h: 50 };
  it('returns the box containing the point', () => {
    expect(hitTest([box], 15, 25)?.id).toBe('a');
  });
  it('returns null outside', () => {
    expect(hitTest([box], 9, 25)).toBeNull();
    expect(hitTest([box], 111, 25)).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/map.test.js`
Expected: FAIL — `../options/map.js` not found.

- [ ] **Step 3: Implement `options/map.js`**

```js
export function computeMapLayout(rects, canvasW, canvasH, pad = 16) {
  if (rects.length === 0) return { scale: 1, offsetX: 0, offsetY: 0, boxes: [] };
  const minX = Math.min(...rects.map((r) => r.left));
  const minY = Math.min(...rects.map((r) => r.top));
  const maxX = Math.max(...rects.map((r) => r.left + r.width));
  const maxY = Math.max(...rects.map((r) => r.top + r.height));
  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  const scale = Math.min((canvasW - 2 * pad) / spanX, (canvasH - 2 * pad) / spanY);
  const boxes = rects.map((r) => ({
    id: r.id,
    x: pad + (r.left - minX) * scale,
    y: pad + (r.top - minY) * scale,
    w: Math.max(r.width * scale, 2),
    h: Math.max(r.height * scale, 2),
    preset: r,
  }));
  return { scale, offsetX: minX, offsetY: minY, boxes };
}

export function hitTest(boxes, cx, cy) {
  return boxes.find((b) => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) ?? null;
}

const PALETTE = ['#0a84ff', '#12b0ff', '#ff9400', '#57ff89', '#be95ff', '#ff4b56'];

export function drawMap(presets, canvas, onSelect) {
  const ctx = canvas.getContext('2d');
  const { boxes } = computeMapLayout(presets, canvas.width, canvas.height);
  const css = getComputedStyle(document.documentElement);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = css.getPropertyValue('--line').trim() || '#8882';
  for (const [i, b] of boxes.entries()) {
    ctx.fillStyle = PALETTE[i % PALETTE.length];
    ctx.globalAlpha = 0.35;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = PALETTE[i % PALETTE.length];
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = css.color || '#000';
    ctx.font = '12px system-ui';
    ctx.fillText(b.preset.name, b.x + 4, b.y + 14);
  }
  canvas.onclick = (ev) => {
    const rect = canvas.getBoundingClientRect();
    const sx = canvas.width / rect.width,
      sy = canvas.height / rect.height;
    const hit = hitTest(boxes, (ev.clientX - rect.left) * sx, (ev.clientY - rect.top) * sy);
    if (hit) onSelect(hit.preset);
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/map.test.js && npm test`
Expected: all PASS.

- [ ] **Step 5: Manual verification**

In the running instance (`npm start`), with 2+ presets saved across different coordinate ranges, confirm: rectangles render side-by-side in correct relative arrangement, preset names are legible, clicking a rectangle loads it into the edit form.

- [ ] **Step 6: Commit**

```bash
git add options/map.js tests/map.test.js
git commit -m "feat: options screen-map preview with hit-testing selection"
```

---

### Task 8: manager window — live window/tab overview UI

**Files:**

- Create: `manager/manager.html`, `manager/manager.css`, `manager/manager.js`, `manager/model.js`, `tests/manager-model.test.js`

**Interfaces:**

- Consumes: `PresetStore` (Task 2), `toWindowUpdateParams` (Task 2).
- Produces:
  - `buildModel(windows, tabsByWindow) -> [{ id, title, activeTab, tabCount, left, top, width, height, tabs }]` (pure, tested)
  - Manager page rendering + live refresh + actions (Focus / Move to preset ▸ / Close; per tab: Focus / Move to window ▸).

- [ ] **Step 1: Write the failing model tests**

`tests/manager-model.test.js`:

```js
import { describe, it, expect } from 'vitest';
import { buildModel } from '../manager/model.js';

const windows = [
  { id: 1, type: 'normal', title: 'W1', left: 0, top: 0, width: 1280, height: 1024 },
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
    },
    {
      id: 12,
      windowId: 1,
      index: 1,
      title: 'Active here',
      url: 'https://a.example',
      pinned: false,
      active: true,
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/manager-model.test.js`
Expected: FAIL — `../manager/model.js` not found.

- [ ] **Step 3: Implement `manager/model.js`**

```js
function label(tab) {
  if (tab.title?.trim()) return tab.title.trim();
  try {
    return new URL(tab.url).host;
  } catch {
    return tab.url || '(empty)';
  }
}

export function buildModel(windows, tabsByWindow) {
  return windows
    .filter((w) => w.type === 'normal')
    .map((w) => {
      const tabs = (tabsByWindow[w.id] ?? []).map((t) => ({
        id: t.id,
        index: t.index,
        title: t.title,
        url: t.url,
        pinned: !!t.pinned,
        active: !!t.active,
        label: label(t),
      }));
      const activeTab = tabs.find((t) => t.active) ?? tabs[0] ?? { label: '(no tabs)' };
      return {
        id: w.id,
        title: w.title || `Window ${w.id}`,
        activeTab,
        tabCount: tabs.length,
        left: w.left,
        top: w.top,
        width: w.width,
        height: w.height,
        tabs,
      };
    });
}
```

Run `npx vitest run tests/manager-model.test.js` → PASS.

- [ ] **Step 4: Implement `manager/manager.html` + `manager/manager.css`**

`manager/manager.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>MonitorMaster — Windows</title>
    <link rel="stylesheet" href="manager.css" />
  </head>
  <body>
    <header>
      <h1>Current Windows</h1>
      <button id="btn-open-options" class="secondary">Manage presets…</button>
      <button id="btn-new-window">New Window</button>
    </header>
    <ul id="windows"></ul>
    <template id="tpl-window">
      <li class="window">
        <div class="row head">
          <strong class="wtitle"></strong>
          <span class="coords"></span>
          <span class="count"></span>
          <span class="spacer"></span>
          <button class="focus secondary">Focus</button>
          <label class="move-to"
            >Move to
            <select class="preset-select">
              <option value="">— preset —</option>
            </select></label
          >
          <button class="close secondary">Close</button>
          <button class="expand secondary">Tabs ▾</button>
        </div>
        <ul class="tabs" hidden></ul>
      </li>
    </template>
    <template id="tpl-tab">
      <li class="row tab">
        <span class="dot"></span><span class="tlabel"></span>
        <span class="spacer"></span>
        <button class="focus secondary">Focus</button>
        <label class="move-to"
          >Move to window
          <select class="win-select"></select
        ></label>
      </li>
    </template>
    <script type="module" src="manager.js"></script>
  </body>
</html>
```

`manager/manager.css`:

```css
:root {
  color-scheme: light dark;
  --accent: #0a84ff;
  --line: color-mix(in srgb, currentColor 20%, transparent);
}
body {
  font: 14px/1.5 system-ui;
  margin: 0;
}
header {
  display: flex;
  align-items: baseline;
  gap: 1rem;
  padding: 1rem 1.25rem;
  border-bottom: 1px solid var(--line);
}
h1 {
  font-size: 1.2rem;
  margin: 0;
}
button {
  background: var(--accent);
  color: #fff;
  border: 0;
  border-radius: 6px;
  padding: 0.35rem 0.7rem;
  cursor: pointer;
}
button.secondary {
  background: transparent;
  color: inherit;
  border: 1px solid var(--line);
}
ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
.window {
  border-bottom: 1px solid var(--line);
  padding: 0.6rem 1.25rem;
}
.row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.row.tab {
  padding-left: 1.5rem;
}
.spacer {
  flex: 1;
}
.coords,
.count {
  font-family: ui-monospace, monospace;
  opacity: 0.7;
  font-size: 0.85rem;
}
.dot {
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--accent);
  flex: none;
}
.tabs {
  margin-top: 0.5rem;
  display: grid;
  gap: 0.35rem;
}
select {
  max-width: 26rem;
}
```

- [ ] **Step 5: Implement `manager/manager.js`**

```js
import { PresetStore } from '../background/preset-store.js';
import { toWindowUpdateParams } from '../background/preset-store.js';
import { buildModel } from './model.js';

const browser = globalThis.browser ?? globalThis.chrome;
const store = new PresetStore(browser.storage.local);
const $windows = document.getElementById('windows');
const tplWindow = document.getElementById('tpl-window');
const tplTab = document.getElementById('tpl-tab');
let presets = [];

async function snapshot() {
  const windows = await browser.windows.getAll();
  const tabsByWindow = {};
  for (const w of windows) tabsByWindow[w.id] = await browser.tabs.query({ windowId: w.id });
  return buildModel(windows, tabsByWindow);
}

function el(tpl, cls, sel) {
  return tpl.content.querySelector(sel ?? `.${cls}`);
}

async function render() {
  const model = await snapshot();
  presets = await store.all();
  const otherWindows = (id) => model.filter((w) => w.id !== id);
  $windows.replaceChildren(
    ...model.map((w) => {
      const li = tplWindow.content.querySelector('li').cloneNode(true);
      li.querySelector('.wtitle').textContent = w.title;
      li.querySelector('.coords').textContent = `${w.left},${w.top} — ${w.width}×${w.height}`;
      li.querySelector('.count').textContent = `${w.tabCount} tabs`;
      const sel = li.querySelector('.preset-select');
      for (const p of presets) sel.append(new Option(p.name, p.id));
      li.querySelector('.focus').onclick = () => browser.windows.update(w.id, { focused: true });
      li.querySelector('.close').onclick = () => browser.windows.remove(w.id);
      sel.onchange = async () => {
        const p = presets.find((x) => x.id === sel.value);
        if (p) await browser.windows.update(w.id, toWindowUpdateParams(p));
        refresh();
      };
      const tabsUl = li.querySelector('.tabs');
      li.querySelector('.expand').onclick = (e) => {
        tabsUl.hidden = !tabsUl.hidden;
        e.target.textContent = tabsUl.hidden ? 'Tabs ▾' : 'Tabs ▴';
      };
      for (const t of w.tabs) {
        const tli = tplTab.content.querySelector('li').cloneNode(true);
        tli.querySelector('.tlabel').textContent = `${t.pinned ? '[pin] ' : ''}${t.label}`;
        if (t.active) tli.querySelector('.dot').style.visibility = 'visible';
        else tli.querySelector('.dot').style.visibility = 'hidden';
        const wsel = tli.querySelector('.win-select');
        for (const o of otherWindows(w.id))
          wsel.append(new Option(`${o.title} (${o.tabCount})`, o.id));
        wsel.onchange = async () => {
          await browser.tabs.move(t.id, { windowId: Number(wsel.value), index: -1 });
          refresh();
        };
        tli.querySelector('.focus').onclick = async () => {
          await browser.windows.update(w.id, { focused: true });
          await browser.tabs.update(t.id, { active: true });
        };
        tabsUl.append(tli);
      }
      return li;
    }),
  );
}

let timer = null;
function refresh() {
  clearTimeout(timer);
  timer = setTimeout(render, 150);
}

for (const ev of [
  browser.tabs.onUpdated,
  browser.tabs.onCreated,
  browser.tabs.onRemoved,
  browser.tabs.onMoved,
  browser.tabs.onAttached,
  browser.tabs.onDetached,
  browser.tabs.onActivated,
  browser.windows.onCreated,
  browser.windows.onRemoved,
  browser.windows.onFocusChanged,
])
  ev.addListener(refresh);
browser.windows.onRemoved.addListener((id) => {
  if (id === browser.windows.WINDOW_ID_CURRENT) window.close();
});

document.getElementById('btn-open-options').onclick = () => browser.runtime.openOptionsPage();
document.getElementById('btn-new-window').onclick = async () => {
  const p = presets[0];
  await browser.windows.create(
    p ? { url: '', left: p.left, top: p.top, width: p.width, height: p.height } : { url: '' },
  );
  refresh();
};

await render();
```

Note: `browser.tabs.update` is used here — covered by the `tabs` permission already declared.

- [ ] **Step 6: Run tests + lint**

Run: `npm test` → PASS. Run: `npx web-ext lint` → no errors.

- [ ] **Step 7: Manual verification**

With `npm start`: open 2 windows, several tabs. Right-click toolbar icon → Current Windows… (or left-click icon). Verify: both windows listed with live titles/tab counts, expand shows tabs, Move to ▸ preset repositions window, per-tab Move to window moves tabs live (list refreshes without reopen), Close removes a window, closing the manager itself leaves no ghost state (reopen works).

- [ ] **Step 8: Commit**

```bash
git add manager/ tests/manager-model.test.js
git commit -m "feat: manager window UI — live window/tab overview with move, focus, close"
```

---

### Task 9: Documentation + final verification

**Files:**

- Create: `README.md`, `docs/testing.md`

**Interfaces:**

- Consumes: the finished extension.
- Produces: user docs + manual test matrix (spec's testing requirement).

- [ ] **Step 1: Write `docs/testing.md`** — the spec's manual matrix, verbatim checklist:

```markdown
# Manual Test Matrix

Load: `npm start` (temporary profile) or about:debugging → Load Temporary Add-on.

| #   | Scenario             | Steps                                                                                                                 | Expected                                                             |
| --- | -------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | Single monitor spawn | Save preset 0,0,1200,1000. Page ▸ Create New Window ▸ preset                                                          | Window at top-left                                                   |
| 2   | Dual monitor spawn   | Preset 1920,0,1900,1040. Create window                                                                                | Appears on monitor 2                                                 |
| 3   | Negative coords      | Preset -1920,0,… with monitor left of primary                                                                         | Appears on left monitor                                              |
| 4   | OS clamping          | Preset 50000,50000                                                                                                    | Window lands clamped to edge; no crash                               |
| 5   | Capture round-trip   | Position window manually, action ▸ Create New Window ▸ Use Current Position; restart browser; create from that preset | Clone appears at captured position                                   |
| 6   | Link open            | Right-click a link ▸ preset                                                                                           | New window at preset with that URL                                   |
| 7   | Blocked scheme       | Right-click `javascript:` bookmarklet-style link                                                                      | Blank window + notification                                          |
| 8   | Tab move to window   | 2 windows; tab ▸ window row                                                                                           | Tab appended                                                         |
| 9   | Tab move to tab      | tab ▸ a specific tab row                                                                                              | Tab lands adjacent                                                   |
| 10  | Pinned tab move      | Drag-free move of pinned tab via menu                                                                                 | Allowed or notified; no ghost                                        |
| 11  | Tab to new window    | tab ▸ New Window at… ▸ preset                                                                                         | Tab relocated into positioned window                                 |
| 12  | Stale menu           | Close window W; within 200 ms click W's menu row                                                                      | Notification "no longer exists"-style, no crash                      |
| 13  | Internal page        | Right-click page area of about:home                                                                                   | MonitorMaster absent from page menu; toolbar-button menu still works |
| 14  | Persistence          | Add/edit/delete presets; restart                                                                                      | State matches last edit                                              |
| 15  | Manager live refresh | Open manager; open/close tabs & windows elsewhere                                                                     | List updates ≤1 s                                                    |
```

- [ ] **Step 2: Write `README.md`**

```markdown
# MonitorMaster

Multi-monitor productivity for Firefox: position presets, context-menu window
control, and a window/tab manager.

## Features

- **Position presets** — global (x, y, w, h) positions you can type manually
  or capture from the current window (offset recorded to identify monitors
  without reading system screen data).
- **Context menus** — right-click page content (`page`/`frame`), links
  (`link`), the toolbar button (`action`), the Tools menu (`tools_menu`), and
  tabs (`tab`) to create windows at presets, move windows, open links in
  positioned windows, and move tabs between windows.
- **Manager window** — live overview of all windows and their tabs (like
  Winger/Tabby), with focus / move-to-preset / close actions.
- **Options page** — preset CRUD with a screen-map preview.

## Development

    npm install
    npm test        # vitest unit + integration tests
    npm run lint    # web-ext lint
    npm start       # run in a temporary Firefox profile

## Architecture

See docs/superpowers/specs/2026-12-28-monitor-master-design.md

- `background/` — MV3 event page: preset-store, menu builders, action router
- `options/` — preset management UI + canvas screen map
- `manager/` — window/tab overview UI
- `tests/` — Vitest suites (pure modules + fake browser)

## Known limitations

- Right-click is unavailable on internal pages (`about:*`) except via the
  toolbar button and Tools menu.
- Tabs can move between windows of the same Firefox profile only (browser
  API scope).
- Mixed-DPI monitor setups may show small offsets; coordinates are clamped by
  the OS.
```

- [ ] **Step 3: Final verification**

Run: `npm test` → all suites PASS.
Run: `npx web-ext lint` → 0 errors.
Run the manual matrix `docs/testing.md` items 1–5, 8–11, 13–14 in `npm start`; check off results in the file.

- [ ] **Step 4: Commit**

```bash
git add README.md docs/testing.md
git commit -m "docs: README and manual test matrix"
```

---

## Self-Review Notes (completed at plan write time)

- **Spec coverage:** positioning presets (T2), capture+offset (T2, T6, T8 menu path), context menu trees incl. corrected `page/link/action/tools_menu` contexts (T3, T5), tab move across windows (T4, T8), options page + screen map (T6, T7), manager UI (T8), error handling rows for missing presets/stale windows/blocked schemes/clamping (T4 + T5 notify; clamping is OS behavior, tested via matrix #4), testing matrix (T9). Deferred per spec non-goals: sessions, keyboard shortcuts, tiling engine.
- **Type consistency:** `handleMenuClick(id, info, deps)` signature fixed in T4 and reused in T5; `refreshMenus({browser, store, menus})` defined T5 step 3, tested T5 step 1; `PresetStore` methods used identically in T2/4/5/6/8; `buildModel` output consumed by manager render with same field names; menu id prefixes in T3 match router parsing in T4.
- **Placeholders:** none; every code step is complete. Task 5's integration test derives preset ids from the store at runtime, so it needs no hand-editing.
