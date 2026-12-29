# Changelog

All notable changes to this project are documented here.
Format loosely follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

## [0.3.0] - 2026-12-29

### Added

- First-run experience: 5 general presets auto-seeded from window geometry on
  a fresh install, with a welcome notification
- Popup keyboard navigation: Tab/arrow keys cycle window & tab rows, Enter
  activates, Escape closes; visible focus rings
- Project skeleton: MIT LICENSE, NOTICE (Winger GPL-3.0 / Tabby MPL-2.0
  design-reference attribution), CONTRIBUTING, CHANGELOG, issue & PR templates
- CI (GitHub Actions): lint:js, format check, tests, web-ext lint, xpi build
  artifact; release job on version tags
- Tooling: ESLint 9 flat config, Prettier, .editorconfig, vitest coverage
  (thresholds; background glue excluded by design), scripts/set-version.js
  (single-source versioning), build/sign npm scripts
- jsdom smoke tests for the interactive screen map (pointer round-trips,
  hit-testing, preview mapping)

### Changed

- notify() falls back to console when notifications are suppressed
- Options init batches redraws into a single first paint

## [0.2.0] - 2026-12-28

### Added

- Manager as toolbar **popup** (left-click) with Tabby-styled UI: per-window
  sections, Search Tabs, favicons, hover controls, light/dark/system theme
- Options page: title, Winger-style layout, Tabby palette
- 5 general presets (Full, halves, 2/3–1/3)
- FancyZones-style layout maker: 8 templates, live preview on screen map,
  drag-to-draw custom zones, set-area-from-window (no OS probes)
- Theme system: `shared/tokens.css`, `shared/theme.js`, persisted setting
- Active-tab favicon in window headers

### Fixed

- Firefox requires the `menus` permission string (menus were never registering)
- Screen-map clipped presets on secondary monitors (union bounds)
- Move-tab-to-new-window produced a blank/jumbled window (`url: ''` and an
  extra phantom tab); now uses `tabs.move(WINDOW_ID_NONE)` + reposition
- Drag-created zones produced invalid float coordinates
- Search left empty window blocks visible
