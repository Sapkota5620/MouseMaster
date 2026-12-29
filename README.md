# MonitorMaster

> ⚠️ **Note: this project is 100% AI-made.** All code, tests, documentation,
> and design decisions were produced by AI agents (planned, implemented,
> reviewed, and fixed by LLMs with human direction). No human-written code.

> Repository: https://github.com/Sapkota5620/MouseMaster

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
- **Toolbar popup manager** — click the toolbar icon for a live overview of
  all windows and their tabs (like Winger/Tabby), with focus /
  move-to-preset / close / move-tab actions. Hides automatically on focus
  loss. Right-clicking the icon opens the command menu.
- **Options page** — preset CRUD with an interactive FancyZones-style screen
  map (drag to draw zones, layout templates), import/export presets as JSON.
- **Keyboard shortcuts** — `Alt+Shift+1..4` snap the current window to presets
  1-4, `Alt+Shift+M` opens the popup. Rebind in
  _Settings → Add-ons → Manage Extension Shortcuts_.

## Development

    npm install
    npm test        # vitest unit + integration tests
    npm run lint    # web-ext lint
    npm start       # run in a temporary Firefox profile

## Architecture

See docs/superpowers/specs/2026-12-28-monitor-master-design.md

- `background/` — MV3 event page: preset-store, menu builders, action router
- `options/` — preset management UI + canvas screen map
- `manager/` — toolbar popup window/tab overview UI
- `tests/` — Vitest suites (pure modules + fake browser)

## Known limitations

- Right-click is unavailable on internal pages (`about:*`) except via the
  toolbar button and Tools menu.
- Tabs can move between windows of the same Firefox profile only (browser
  API scope).
- Mixed-DPI monitor setups may show small offsets; coordinates are clamped by
  the OS.
