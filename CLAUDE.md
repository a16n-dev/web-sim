# web-sim

A React Native simulator in a Chrome tab. See README.md for how it works.

- `packages/web-sim` is the tool: `src/node` (dev server, overrides, platform split, doctor), `src/client/shell`
  (the drawn device), `src/client/app` (the app's frame), `src/runtime` (what overrides import), `overrides/`
  (built-in overrides, one folder per package).
- Node code runs as TypeScript through Node's type stripping (Node >= 22.18): imports use `.ts` extensions and only
  erasable syntax (no enums, no parameter properties).
- Try changes against `examples/expo-default`: `pnpm example`, then http://localhost:5310.
- A new built-in override targets the narrowest version range you have tested, and says why in `note`.
