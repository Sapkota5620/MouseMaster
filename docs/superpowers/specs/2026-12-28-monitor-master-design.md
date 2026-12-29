# MonitorMaster — Firefox Extension Design

**Date:** 2026-12-28
**Status:** Approved (brainstorming session)

## Problem Statement

Users running multiple Firefox instances across multiple monitors (or ultrawide
displays) waste time dragging newly spawned windows and tabs into useful
positions. Existing extensions each solve part of the problem:

- **Tabby Window Tab Manager / Winger** — good window/tab overview UI and
  saving, but cannot set window positions and lack context-menu actions.
- **Window Resizer (webextension)** — can set positions and understands
  monitor geometry, but has no context-menu integration.
- **OtherWindow** — nice context-menu integration, but no positioning.

MonitorMaster combines: positioning presets, a window/tab overview UI, and
full context-menu workflows.

## Goals

1. Spawn/move Firefox windows to user-defined `(x, y)` positions.
2. Let the user fully customize those positions (presets), including capturing
   the current position of a window.
3. Move or create tabs using those positions (new window at preset).
4. Move tabs between Firefox windows (instances).
5. All core actions reachable from context menus on the tab strip/tab and on
   the browser window background.

## Non-Goals (v1)

- Tab/session save & restore (Winger/Tabby feature) — future version.
- Window snapping/tiling engine — presets emulate tiling; no live snapping.
- Per-monitor preset scoping — presets are global.
- Keyboard shortcuts — possible later (Window Resizer has them; deferred).

## Architecture

Firefox WebExtension, **Manifest V3** (`browser_specific_settings.gecko` with
a fixed extension ID for AMO distribution).

### Components

| Component                                | Responsibility                                                                                                               |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `background.js` (event page)             | Context menu registration/handling, window/tab operations, preset resolution, position capture                               |
| `preset-store.js` (module in background) | CRUD for presets, persistence via `browser.storage.local`, monitor-offset math                                               |
| `options.html/js`                        | Preset management page: list/add/edit/delete presets, capture current position, screen-map preview                           |
| `manager.html/js`                        | "Current Windows" overview UI (Tabby/Winger-style): live list of windows with expandable tab lists, move/close/focus actions |

`manager.html` opens as a **Firefox window** (`windows.create({ url, ... })`)
so it can be positioned on any monitor like any other window — not as a
popup, which is tied to the toolbar.

### Permissions

- Required permissions: **`tabs`, `storage`, `contextMenus`,
  `notifications`** (notifications only for error toasts). No
  `browserSettings`, no host permissions — positioning uses the `windows`
  API only.
- No content scripts needed for v1; everything uses browser APIs.
  Available menu contexts (MDN `menus.ContextType`, all supported by
  Firefox): `page`, `frame`, `link`, `tab`, `action` (MV3 toolbar button),
  `tools_menu`, `bookmark`. See Context Menu Design below.

## Context Menu Design

Firefox supports these relevant `menus.ContextType` values (MDN):

- **`page`** — right-click the **webpage background** (the closest equivalent
  to a "window background" click; active-tab content area).
- **`frame`** — right-click inside an iframe.
- **`link`** — right-click a link (gives `info.linkUrl` directly).
- **`tab`** — right-click a tab in the tab strip (Firefox-specific).
- **`action`** — right-click the extension toolbar button (Manifest V3).
- **`tools_menu`** — appear in the Firefox Tools / application menu too.

Window-level actions are registered on **`page`, `frame`, `action`, and
`tools_menu`** under a single "MonitorMaster" parent submenu (kept to one
parent item per context to avoid clutter). Link-specific actions use the
dedicated **`link`** context. This means the user can right-click anywhere in
the browsing area and get window controls — no separate workaround needed.

Caveat: `page`/`frame`/`link` do not fire on `about:`/`browser:` internal
pages (e.g., the default home page) — `action` and `tools_menu` cover those
situations.

### Tab context (right-click a tab)

```
MonitorMaster
└── Move Tab to Window ▸
    ├── Window 1 — "Mozilla Firefox" (3 tabs)
    │   ├── [pin] Tab title…
    │   └── Tab title…
    ├── Window 2 — …
    └── ➕ New Window (position at preset ▸)
```

- Selecting a **window** row → `tabs.move(tabId, { windowId })` — the tab
  moves to that window (appended).
- Selecting a **tab** row → move the source tab adjacent to that tab
  (`tabs.move` with `index`).
- "New Window ▸ preset" → move the tab into a newly created window at the
  preset position.
- Menu is rebuilt on demand (when the tab menu opens / on `tabs` change with
  a light debounce) so window/tab lists are fresh.

### Page / frame / action / tools_menu contexts (window-level actions)

```
MonitorMaster
├── Create New Window ▸ {preset list} / {Current Position}
├── Move Window to ▸ {preset list}
└── Current Windows…          (opens the Manager window UI)
```

### Link context

```
MonitorMaster
└── Open Link in New Window ▸ {preset list}
```

- **"Open Link in New Window"**: registered on the **`link`** context, uses
  `info.linkUrl` → `windows.create({ url, left, top, width, height })`.
- **"Create New Window"**: submenu lists presets plus **"Capture Current
  Position"** which creates a preset from the active window's live
  `(left, top, width, height)` before spawning at it.
- **"Move Window to"**: repositions the current window to a preset via
  `windows.update(windowId, { left, top, width, height })`.
- **"Current Windows…"**: opens the Manager UI.

## Data Model

Stored in `browser.storage.local`:

```jsonc
{
  "settings": {
    "version": 1,
    "defaultPresetId": "p1",
    "captureOffset": true, // store monitor offset with captured presets
  },
  "presets": [
    {
      "id": "p1",
      "name": "Monitor 1 — left half",
      "left": 0,
      "top": 0,
      "width": 960,
      "height": 1040,
      "offset": { "x": 0, "y": 0 }, // monitor origin used at capture time
    },
    {
      "id": "p2",
      "name": "Monitor 2 — full",
      "left": 1920,
      "top": 0,
      "width": 1920,
      "height": 1080,
      "offset": { "x": 1920, "y": 0 },
    },
  ],
}
```

### Monitor-offset semantics (privacy-preserving)

The extension never enumerates screen/monitor hardware info. A preset is just
absolute CSS-pixel coordinates (Firefox `windows` API uses device-independent
pixels; negative and >screen values are allowed and clamped by the OS). The
`offset` recorded at capture time is the window's own monitor origin as
reported by `windows.get()` (`left/top` of the window minus stored intent),
and is used only to:

1. Show which preset "belongs" to which spot in the options preview.
2. Offer **"Re-apply relative"** mode: when the display layout changed, the
   preset still places the window at the same _relative_ spot by storing
   `(left - offset.x, top - offset.y)` as the canonical position and adding
   the offset back at apply time when the user opts in.

Default apply mode is **absolute coordinates** (simple, predictable).

### Coordinate conversion

Options UI captures via `windows.get(windowId)` → `left/top/width/height`
(browser pixels). All storage and application use the same units, no
conversion; DPI scaling is handled by the browser. This is noted as a known
fidelity caveat for mixed-DPI setups (see Risks).

## Options Page (Preset Management)

- **Preset list**: cards with name, `(left, top, width, height)`, offset
  badge; edit / duplicate / delete / reorder.
- **"Use Current Window Position" button**: captures active window geometry
  into a new/editable preset (name prompt with auto-suggestion like
  "Position 3 — 1920,0").
- **Screen map preview**: scaled canvas showing monitors inferred from saved
  preset extents (bounding box) + preset rectangles; click-to-select,
  drag-to-adjust (values sync to numeric inputs). Purely visual — no OS
  screen queries.
- Numeric inputs for free-form `(x, y, w, h)` entry with validation.

## Manager UI ("Current Windows")

Tabby/Winger-style page listing all normal browser windows:

- Each window row: title/URL of active tab, tab count, position badge,
  buttons: **Focus**, **Move to preset ▸**, **Close**.
- Expandable: nested list of that window's tabs; clicking a tab focuses it;
  drag-and-drop between windows is out of scope — use per-tab "Move ▸
  (window list)" buttons instead.
- Live updates via `tabs`/`windows` event listeners (onUpdated/onMoved/
  onRemoved with debounced refresh).
- The manager window itself is positioned at the default preset (or center of
  the calling window) when opened.

## Error Handling

| Case                                                       | Behavior                                                            |
| ---------------------------------------------------------- | ------------------------------------------------------------------- |
| Preset coordinates outside any display                     | Firefox/OS clamps; toast notification "Position clamped by system"  |
| `windows.create` with URL blocked (about:*, chrome://)     | Skip URL, create blank window, notify                               |
| Storage quota / write failure                              | Show inline error in options; context actions fall back to defaults |
| Menu rebuild race (window closed between render and click) | Catch `browser.Runtime.LastError`, notify "Window no longer exists" |
| Negative coordinates (left-of-primary monitor)             | Valid; stored/applied as-is                                         |
| Active window not found for capture                        | Disable capture, show hint                                          |

## Testing

- **Manual matrix** (documented in `docs/testing.md`): single monitor,
  dual monitor (side-by-side, different resolutions), window spawn/move via
  every menu path, capture round-trip (capture → restart → apply), tab move
  between 2+ windows incl. pinned tabs, clamping behavior.
- **Unit tests** (Vitest) for pure logic: preset CRUD reducers, offset
  math/relative re-apply, menu tree builder (input: windows+tabs snapshot →
  output: expected menu items), coordinate validation.
- **Extension smoke harness**: `web-ext run` with a temporary profile;
  scripted fixture (2 windows, 4 tabs) via browser console helper.

## Distribution & Repo Layout

```
monitor-master/
├── manifest.json
├── background/
│   ├── background.js
│   ├── preset-store.js
│   └── menus.js
├── options/          (html, css, js)
├── manager/          (html, css, js)
├── icons/
├── tests/
└── docs/
```

Built with vanilla JS + ES modules (no bundler for v1 — Firefox MV3 supports
`background.scripts` module type). `web-ext` for dev/run, Vitest for unit
tests.

## Risks / Known Limitations

1. **"Window background" = `page` context**, which covers webpage
   backgrounds only — toolbars, tab strip gaps, and internal pages
   (`about:home`, New Tab) have no extension right-click. Mitigated by
   also registering on `action` + `tools_menu`.
2. **Mixed-DPI multi-monitor**: browser window API units can be inconsistent
   across OSes; v1 accepts OS clamping, revisit if user reports issues.
3. **Menu freshness**: Firefox has no "menu will open" event for the tab
   context; we refresh the window/tab subtree on a debounce of
   tabs/windows events, which is ≤200 ms stale in the worst case.
4. **Multiple Firefox profiles** can't see each other's windows (browser
   API is per-profile) — "move tab across instances" is scoped to windows
   within the same profile/instance. (Confirmed acceptable interpretation of
   requirement 4.)
