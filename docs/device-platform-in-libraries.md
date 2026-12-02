# Libraries that see the device's platform: design proposal

Status: option C approved and built (2026-12-03). expo-router 58's bundled React Navigation is the first package opted in.

## Summary

App code already runs as if on the device: in the project's own files `Platform.OS` is `ios` or `android`,
`Platform.select` picks the device's branch, `process.env.EXPO_OS` is the device's platform, and `.ios.tsx` /
`.android.tsx` files load (`src/node/platform.ts`, `src/client/react-native/app.ts`). What still sees `web` is every
dependency in `node_modules`, and that is where the visible gap is: React Navigation's header, back button, tab bar,
transitions and fonts all branch on `Platform.OS`, so a stack screen in the simulator gets React Navigation's *web*
header, not the iOS or Android one.

Flipping every library to the device's platform would break the simulator, because the same `Platform.OS` checks
also choose browser-only code paths (gesture handling, linking, frame measurement). The proposal is to make it
**opt-in per package and version range**, the way overrides already work: a new override field
`platform: 'device'` makes the matching package (or some of its files) see the device's platform, and web-sim ships
that rule for the packages it has tested, starting with React Navigation.

## What the code does today

| | App code | Dependencies |
| --- | --- | --- |
| `import 'react-native'` | `app.ts`: react-native-web plus a `Platform` that reports the device | `library.ts`: react-native-web, `Platform.OS === 'web'` |
| File resolution | `.ios` → `.native` → plain → `.web` | `.web` → plain |
| `process.env.EXPO_OS` | the device's platform (a transform on app files) | `'web'` (a `define` in Vite and in the pre-bundle) |
| expo-modules-core's own `Platform` | `web` | `web` |

"App code" is a file under the project root and outside `node_modules` (`PlatformScope.isAppSource`). Two
consequences worth knowing:

- **Workspace packages count as dependencies.** In a pnpm monorepo with `injectWorkspacePackages` (a production app's setup),
  `@app/theme`, `@app/api` and friends are copies in `node_modules`, so they see `web`. None of that app's packages
  branch on the platform today, so this changes nothing for that app now, but it would surprise the next monorepo.
- **expo-modules-core has its own `Platform`** (`Platform.OS` from `expo`), which libraries such as expo-router also
  read. It reports `web` everywhere, app code included.

## Where libraries branch on the platform

Counted in a production Expo app's `node_modules`: files that the web build loads (no `.ios`/`.android`/`.native` suffix) and that
read `Platform.OS` or `Platform.select`.

| Package | Files | What the branches decide |
| --- | --- | --- |
| expo-router | 48 (+21 reading `EXPO_OS`) | Mostly its bundled React Navigation: header layout, back button, header height, title alignment, tab bar item, fonts, stack transitions. Also linking and the initial URL (`ExpoRoot`, `getLinkingConfig`) |
| react-native-gesture-handler | 34 | Whether handlers attach through the web implementation (`createHandler`: `Platform.OS === 'web'`), `Pressable` behaviour, Android ripple |
| react-native-screens | 24 | Native screen containers vs plain views |
| react-native-keyboard-controller | 23 | Keyboard animation paths per OS; on web the module is a no-op |
| react-native-svg | 8 | Renderer details |
| expo-modules-core | 7 | Its own `Platform`, native module lookup |
| react-native-sortables, flash-list, otp-entry, reanimated | 2–4 each | Small layout and gesture details |
| @react-navigation/* (standalone) | 0 | That app uses the copy inside expo-router |

The branches fall into two kinds, often in the same file:

1. **Look and feel**: `Platform.select({ ios: …, android: …, default: … })` for sizes, colours, fonts, layout. Here
   the device's platform is what we want; `web`/`default` is the wrong answer.
2. **What the runtime can do**: `Platform.OS === 'web'` to take a path that works in a browser (DOM listeners,
   `window.location`, web gesture handlers, no native driver). Here `web` is the right answer, because the code
   really is running in a browser, and the native path calls something that isn't there.

Examples of kind 2 that would break under a global flip:

- **Gesture handler**: `createHandler.js` registers the web gesture implementation only when `Platform.OS === 'web'`.
  As `ios`, every gesture (and with it swipe-back, sheets, sortables) stops working.
- **expo-router**: `ExpoRoot` reads the initial URL from `window.location` only on web; the native path goes through
  `Linking.getInitialURL` with a timeout, and deep links and reloads would land on the wrong route.
- **React Navigation elements**: `useFrameSize` listens to the DOM on web and uses `onLayout` otherwise;
  `SafeAreaProviderCompat` measures the window on web. These probably work either way, but need checking.
- **`useNativeDriver: Platform.OS !== 'web'`** in several packages: react-native-web warns and falls back, so this
  is noise rather than a break.

## Options

### A. Leave it (today)

Libraries see `web`. Correct runtime behaviour; React Navigation looks like its web build. Every fix to the look is
a `files` or `patch` override on a specific component.

### B. Every library sees the device's platform

One switch; the closest to a phone in principle. In practice it breaks gestures and linking on day one (above), and
every further library is a new way to break. It would also tempt resolving `.ios.js` files in `node_modules`, which
load native modules. Not recommended.

### C. Opt-in per package and version range (recommended)

A new override field:

```ts
// overrides/expo-router/overrides.ts
{
  versions: '>=58 <59',
  note: "React Navigation's header, back button and tab bar as on the device; linking stays on its web path",
  platform: { device: ['build/react-navigation/**'] },   // or platform: 'device' for the whole package
}
```

- Only `Platform.OS`, `Platform.select`, `Platform.Version` and `process.env.EXPO_OS` change. File resolution in
  `node_modules` stays web (`.web.js`, then plain), so no native module is reached through a `.ios.js` file.
- Scoped to a version range like every override, so an upgrade that adds a new `Platform.OS === 'web'` check falls
  back to `web` with the usual "no override for this version" warning, rather than breaking silently.
- `files` globs let a package opt in only where its branches are look and feel. For expo-router that is the bundled
  React Navigation, not `ExpoRoot` or linking.
- Projects can opt in their own packages from `web-sim.config.ts` (`devicePlatform: ['@app/theme']`), which also
  covers workspace packages in a monorepo. Built-in rules are added only after testing, per the existing rule for
  overrides.
- `web-sim doctor` lists dependencies whose web build branches on the platform and says which ones see the device's,
  so it is clear where a `web` branch is still in play.

Cost: medium. A new shim, a resolve rule in both the Vite plugin and the pre-bundle's esbuild plugin, a per-file
`EXPO_OS` replacement, the config field, doctor output, then testing each built-in opt-in on both platforms.

### D. Patch individual look-and-feel spots

Keep libraries on `web` and patch, say, React Navigation's `Header` to the iOS layout. Precise, but it re-implements
what the library already has for iOS and Android, one component at a time, and drifts on every release.

## How C works

1. **A third `react-native` shim.** `src/client/react-native/library-device.ts`: `library.ts` with `app.ts`'s
   `Platform` (and `PixelRatio`). It reads the device from `web-sim/runtime` when it loads, as `app.ts` does, so the
   pre-bundle stays the same for both platforms: switching device reloads the app, and the shim reads the new one.
2. **Resolving `react-native` by importer.** The esbuild plugin that builds the pre-bundle (`PlatformScope.esbuildPlugin`)
   already sends every `react-native` import to `library.ts`. It would look up the importing file's package and
   version in the override registry (the same lookup `files` overrides use) and send matching files to
   `library-device.ts`. The Vite plugin does the same for dependencies served unbundled. Deep imports of
   `react-native/Libraries/Utilities/Platform` follow the same rule.
3. **`process.env.EXPO_OS`.** Today it is a `define` to `'web'`. For opted-in files the pre-bundle's `onLoad` replaces
   it with a runtime read (`globalThis.__webSimPlatform`, set by the runtime before the app loads), again so the
   pre-bundle does not depend on the platform.
4. **expo-modules-core's `Platform`.** Its `OS` comes from react-native's `Platform`, so it follows whichever shim
   expo-modules-core itself resolves to. It stays `web`; packages that read it (expo-router's linking code) keep the
   web path, which is what we want. If a look-and-feel branch turns up that reads it, that is a separate, small
   override.
5. **Pre-bundle key.** The pre-bundle is already keyed by a hash of every override file, so adding or changing a
   `platform` rule rebuilds it.

## Risks and what to test

- **Mixed branches inside one file.** React Navigation's `PlatformPressable` uses `Platform.OS === 'web'` for `href`
  links and the cursor. As `ios` it renders a plain button, which is what a phone does. Each built-in opt-in needs a
  pass through its `=== 'web'` checks.
- **Things that render differently but not better.** React Navigation's iOS header uses a blur background via
  `MaskedView` on iOS (`MaskedView.ios.js`, not loaded). With web file resolution it gets the plain fallback; worth
  checking it still draws.
- **Doubled work with existing overrides.** The NativeTabs and NativeStack overrides already draw some platform UI.
  Opting React Navigation in should not change them, but the stack header they sit under will change look.
- **A production app's keyboard.** The keyboard web-sim draws (`plugins/keyboard`) takes its colour from the simulator's
  appearance setting (`sim.appearance` in `shell.tsx`), not from `Platform.OS` in any library, so this proposal
  would not change it. A dark keyboard in a light-looking app points at the simulator's appearance (or the input's
  `keyboardAppearance`, which the drawn keyboard ignores today), and is being fixed separately.

Test plan for the first opt-in (expo-router's React Navigation): `examples/expo-default` and a production Expo app on iPhone 17 Pro and
Pixel 9, light and dark. Stack header and back button against Xcode's Simulator (see the iOS reference shots),
swipe-back, tabs, a modal, deep link reload, then `web-sim doctor`.

## Decisions

1. Option C: opt-in per package and version range.
2. First built-in opt-in: expo-router 58's bundled React Navigation (`build/react-navigation/`). Standalone
   `@react-navigation/*` waits until an app that uses it is tested.
3. Workspace packages stay dependencies unless listed in `devicePlatform`; revisit if a monorepo needs it by default.

## What was built

- `platform: 'device' | { device: paths }` on an override rule, and `devicePlatform: string[]` in the config.
- Opted-in files import `react-native` as app code does (`app.ts`), read `process.env.EXPO_OS` from the simulator
  when the app runs, and load the device's `.ios` / `.android` image variants (React Navigation's iOS back chevron is
  `back-icon@3x.ios.png`). All three are decided at run time, so the pre-bundle serves both platforms.
- The pre-bundle's hash now covers the `react-native` shims and the override-applying code, so editing them rebuilds it.
- `web-sim doctor` says which packages see the device's platform.
- Checked: a stack header in `examples/expo-default` on iPhone 17 Pro (centred title, chevron with the previous
  screen's title) and Pixel 9 (Material header); a large production app signs in and switches tabs on both, looking as
  it did before (it hides React Navigation's headers).
