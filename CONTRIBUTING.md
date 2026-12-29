# Contributing

> Note: this project is 100% AI-made; PRs are reviewed in the same spirit —
> automated checks first, and please describe human-verifiable behavior.

## Dev setup

```bash
npm install
npm test          # vitest unit + integration
npm run lint      # web-ext manifest/extension lint
npm run lint:js   # eslint
npm run format    # prettier
npm start         # temporary Firefox profile with the extension loaded
```

## Layout

- `background/` — MV3 event page: pure modules (`preset-store`, `menus`,
  `zones`, `settings`) + thin glue (`background.js`, `background-core.js`)
- `shared/` — design tokens + theme system
- `options/`, `manager/` — extension pages (vanilla ES modules, no framework)
- `tests/` — Vitest; browser APIs are faked via `tests/fakes.js`

## Rules

1. New logic goes in **pure modules** with unit tests before wiring DOM or
   `browser.*` calls; glue stays thin.
2. Menu ids are a protocol: `menus.js` builds them, `actions.js` parses them.
   Change both sides together; integration test must stay green.
3. Never add OS/screen probing; window geometry comes from the `windows` API
   only (privacy invariant from the spec).
4. Version bumps: `node scripts/set-version.js X.Y.Z` then tag `vX.Y.Z`.
5. Manual GUI checks (docs/testing.md) are required for anything touching
   real window/tab behavior — unit tests cannot see Firefox's quirks.
