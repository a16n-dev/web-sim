# web-sim

A React Native simulator in a Chrome tab. README.md is for users; docs/architecture.md is how it works.

- `packages/web-sim` is the tool: `src/node` (dev server, overrides, platform split, doctor), `src/client/shell`
  (the drawn device), `src/client/app` (the app's frame), `src/runtime` (what overrides import), `overrides/`
  (built-in overrides, one folder per package), `plugins/` (built-in plugins), `src/plugin` (`web-sim/shell`, what
  plugin panels import).
- Node code runs as TypeScript through Node's type stripping (Node >= 22.18): imports use `.ts` extensions and only
  erasable syntax (no enums, no parameter properties). It's published as `@a16n/web-sim` with no build step:
  `bin/web-sim.js` strips types when installed, since Node won't under `node_modules` (see `docs/publishing.md`).
- Try changes against `examples/expo-default`: `pnpm example`, then http://localhost:5310.
- A new built-in override targets the narrowest version range you have tested, and says why in `note`.
- A native module's inputs (battery, network, location, sensors, camera feed, photos, clipboard, locale, biometrics)
  come from a plugin's state, set in its panel and from the CLI, never from the browser's own APIs. Its outputs
  (what the app writes, schedules, stores) show in the panel. Every panel control is reachable by `web-sim set` or
  `web-sim run`, so a scenario can be scripted.
- Test a plugin with `node scripts/try.mjs`, using `{"control": ...}` steps for the CLI's commands and
  `{"panels": true}` then `{"page": "name"}` to see the panel.
- Every icon-only control in the shell (toolbar, panels) has a short label as `aria-label` and `data-tooltip`, which
  the shared tooltip layer (`src/client/shell/tooltips.ts`) shows on hover. Don't use the native `title`. System UI
  drawn inside the phone's screen gets only `aria-label`: phones have no tooltips.
