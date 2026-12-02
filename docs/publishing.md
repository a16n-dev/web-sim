# Publishing web-sim

Teammates run `pnpm dlx @a16n/web-sim dev` from an app checkout and get the latest web-sim. This is how the package
is built and how a new version gets to npm.

## What's published

`packages/web-sim` is published as `@a16n/web-sim`, its TypeScript source as it is: no build step.

- `bin/web-sim.js` is the only JavaScript. Node won't strip types from files under `node_modules`, where an installed
  web-sim lives, so it registers a module hook that strips them with esbuild (only for web-sim's own files, only
  when installed: in this repo Node strips them itself). The same hook resolves `web-sim` and `web-sim/*` to the running
  copy, so a project's `web-sim.config.ts` can import `web-sim` without installing it.
- Vite serves the client, overrides and plugin panels from that source, as it does here.
- `react`, `react-dom`, `react-native-web`, `react-native`, `expo` and `react-native-reanimated` are optional peers:
  web-sim uses the app's copies (Vite dedupes React to the app's), and optional means `pnpm dlx` doesn't install
  them a second time next to web-sim. The ranges are the versions the built-in overrides are tested against; outside
  them pnpm warns, and `web-sim doctor` says what runs and what doesn't.
- The examples depend on it as `"web-sim": "workspace:@a16n/web-sim@*"`, so they keep importing `web-sim`.

Try a build without publishing:

```sh
pnpm -C packages/web-sim pack --pack-destination /tmp/web-sim
cd path/to/app && pnpm dlx /tmp/web-sim/a16n-web-sim-0.1.0.tgz dev
```

`pnpm dlx` caches by tarball path, so give each new tarball its own name (or clear `~/Library/Caches/pnpm/dlx`).

## Proposed release flow

Publish on every push to `main` that touches `packages/web-sim`, as `0.1.<run number>` on the `latest` tag.
Nothing to remember, and `pnpm dlx` picks it up within a day (pnpm's `dlx-cache-max-age`; `pnpm dlx
--config.dlx-cache-max-age=0 @a16n/web-sim dev` gets it at once). Pushing main is already a deliberate step here, so
it doubles as the release.

It uses npm's trusted publishing (GitHub's OIDC token), so there's no npm token to store as a secret.

One-time setup, by Alex:

1. Publish the first version by hand, since npm sets up trusted publishing on a package that exists:
   `cd packages/web-sim && npm publish --access public` (signed in as an owner of `@a16n`).
2. On npmjs.com, the package's Settings, Trusted publishing: GitHub Actions, repository `a16n-dev/web-sim`, workflow
   `publish.yml`.
3. Add the workflow below.

```yaml
# .github/workflows/publish.yml
name: Publish
on:
  push:
    branches: [main]
    paths: [packages/web-sim/**]
permissions:
  contents: read
  id-token: write
jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 24
          registry-url: https://registry.npmjs.org
      - run: pnpm install --frozen-lockfile
      - run: pnpm typecheck
      - run: npm version --no-git-tag-version 0.1.${{ github.run_number }}
        working-directory: packages/web-sim
      - run: npm publish --provenance --access public
        working-directory: packages/web-sim
```

If teammates should get changes more deliberately later, the same workflow can publish to a `next` tag instead, with
`latest` moved by hand (`npm dist-tag add @a16n/web-sim@<version> latest`).
