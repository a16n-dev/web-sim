# web-sim

A React Native device simulator that runs in a Chrome tab. It runs your app's real code on Vite and
react-native-web inside a drawn iPhone or Android device, with the device's screen size, safe areas, status bar,
cutout, navigation bar, rotation and appearance. App code sees the device's platform: `Platform.OS` is `ios` or
`android`, and `.ios.tsx` / `.android.tsx` files load as they would on the device.

```sh
pnpm add -D web-sim     # in an Expo or React Native app (here: workspace:*)
pnpm web-sim dev        # http://localhost:5310
pnpm web-sim doctor     # how each dependency runs in the simulator
pnpm web-sim devices    # the built-in devices
```

In this repo, `pnpm install` then `pnpm example` runs the Expo template in `examples/expo-default`.

## How it works

The shell (`src/client/shell`) draws the device and the system UI, and holds the simulator's state: the device,
orientation and appearance. The app runs in a same-origin iframe exactly the size of the screen, so the window,
`Dimensions` and layout all see a phone. The app reads the simulator's state through `web-sim/runtime`
(`src/runtime`), which reaches the shell through `window.parent`.

### The platform split

App code runs as if on the device. Libraries keep running their web builds, because their native branches call
native modules that do not exist in a browser (`src/node/platform.ts`):

| | App code (in the project, outside `node_modules`) | Dependencies |
| --- | --- | --- |
| `import 'react-native'` | react-native-web, with `Platform` reporting the device | react-native-web, `Platform.OS === 'web'` |
| File resolution | `.ios.tsx` → `.native.tsx` → `.tsx` → `.web.tsx` | `.web.tsx` → `.tsx` |
| `process.env.EXPO_OS` | `ios` / `android` | `web` |

One dev server serves one platform at a time. When the shell switches to a device on the other platform, it tells
the server, which drops the transformed app modules, and the app reloads with the other platform's files. Set
`resolveNativeFiles: false` for an app whose `.web.tsx` files are the ones to simulate.

### Overrides

Whatever a library does on the web that a phone would not, an override changes. Each package's overrides are a
folder with an `overrides.ts`, and they target a range of the package's versions:

```ts
// web-sim/overrides/react-native-safe-area-context/overrides.ts
import { defineOverrides } from 'web-sim'

export default defineOverrides('react-native-safe-area-context', [
  {
    versions: '>=4.10 <6',
    files: { 'lib/module/NativeSafeAreaProvider.web.js': './NativeSafeAreaProvider.tsx' },
  },
])
```

A rule can:

| Field | Does |
| --- | --- |
| `replace` | Replace the package's entry point with a file |
| `files` | Replace files of the package, by their path from the package's root |
| `patch` | Change the package's source files: `{ file, replace(source) }`. A patch that no longer changes its file is an error |
| `stub` | Replace the whole package with a stub where every call does nothing |

- **Versions** are matched per import, against the copy of the package that import reaches, so two installed
  versions can get different overrides. The first rule whose range matches applies. A package that has overrides but
  none for its installed version runs unchanged, with a warning in the terminal and in `web-sim doctor`.
- **Replacement files** are compiled as if they sat where the file they replace sits, so their relative and bare
  imports resolve from inside the package. `web-sim:original` imports the file being replaced, and `web-sim/runtime`
  the simulator's state. Keep no state in a replacement module: it can load twice (in Vite's pre-bundle, and as
  source). Shared state belongs on the shell, through `web-sim/runtime`.
- **Where they come from:** the project's `web-sim/overrides/` (or `overridesDir`), then `overrides` and `stub` in
  `web-sim.config.ts`, then the built-in ones in `packages/web-sim/overrides/`. Project and config rules are tried
  first.
- Overrides are applied as Vite pre-bundles dependencies (`src/node/overrides/plugin.ts`). The pre-bundle is keyed
  by a hash of every override file, and the dev server restarts when one changes, so an edit takes effect on the next
  load.

Built in:

| Package | Override |
| --- | --- |
| `react-native-web` | The platform's system font as the fallback for every font family; presses that show at once and last 130ms; opacity clamped as React Native clamps it; `experimental_backgroundImage`; layout events with a `target` |
| `react-native-safe-area-context` | Insets from the simulated device, updated on rotation |
| `expo-status-bar` | Drives the drawn status bar (React Native's own `StatusBar` does too, through the `react-native` shim) |
| `expo-router` | `NativeTabs` drawn as iOS's floating tab bar or Android's Material navigation bar |
| `expo-modules-core` | Drops type-only imports esbuild rejects |

### `react-native` itself

`react-native` resolves to `src/client/react-native/library.ts` (react-native-web, plus the internals native-only
libraries import at load, `BackHandler`, and a `StatusBar` that drives the shell) and, for app code, to `app.ts`,
which adds the device's `Platform`, `PixelRatio` and Android `StatusBar.currentHeight`. Deep imports such as
`react-native/Libraries/Utilities/codegenNativeComponent` get stand-ins from `deep.ts`, or a stub.

### Appearance

The app's `prefers-color-scheme` answers with the simulated appearance (`src/client/app/appDocument.ts`), so
`useColorScheme`, `Appearance` and `matchMedia` see it and update live, without a reload.

## Configuration

`web-sim.config.ts` in the app's root, all optional:

```ts
import { defineConfig } from 'web-sim'

export default defineConfig({
  appRoot: 'src/app',          // expo-router routes; found on its own
  entry: 'index.ts',           // apps without expo-router
  stub: ['react-native-purchases'],
  devices: [/* more devices, see src/devices/types.ts */],
  defaultDevice: 'pixel-9',
  resolveNativeFiles: true,
  port: 5310,
})
```

tsconfig `paths` become aliases, and `EXPO_PUBLIC_` variables come from the `.env` files. `require('./image.png')`
in app code becomes an import of the asset's URL.

## Devices

Each device is data (`src/devices/types.ts`): the screen in points, pixel ratio, corner radius, cutout (Dynamic
Island, notch, punch-hole or none), insets per orientation, status bar height, navigation (home indicator, home
button, gesture bar, three buttons), and the frame's bezel and colour. Frames are drawn in CSS, not images.
