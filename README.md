# web-sim

A React Native device simulator that runs in a Chrome tab. It runs your app's real code on Vite and
react-native-web inside a drawn iPhone or Android device, with the device's screen size, safe areas, status bar,
cutout, navigation bar, rotation and appearance. App code sees the device's platform: `Platform.OS` is `ios` or
`android`, and `.ios.tsx` / `.android.tsx` files load as they would on the device.

```sh
pnpm dlx @a16n/web-sim dev       # in an Expo or React Native app: http://localhost:5310
pnpm dlx @a16n/web-sim doctor    # how each dependency runs in the simulator
pnpm dlx @a16n/web-sim devices   # the built-in devices
pnpm dlx @a16n/web-sim build     # a static site of the simulator and the app, for any static file server
```

pnpm 11 and later ask before running a dependency's install script, and Vite brings esbuild, which has one. web-sim
doesn't need it to run; `--allow-build=esbuild` answers the question up front:

```sh
pnpm dlx --allow-build=esbuild @a16n/web-sim dev
```

`pnpm dlx` runs the latest published version each time (pnpm keeps it for a day; `--config.dlx-cache-max-age=0`
fetches it now). To pin a version in the app instead, install it under the name `web-sim`, which is what a
`web-sim.config.ts` imports from:

```sh
pnpm add -D web-sim@npm:@a16n/web-sim
pnpm web-sim dev
```

Without installing it, a `web-sim.config.ts` can still `import { defineConfig } from 'web-sim'`: the CLI resolves
`web-sim` to itself.

In this repo, `pnpm install` then `pnpm example` runs the Expo template in `examples/expo-default`. `pnpm showcase`
runs `examples/showcase`, a travel app that uses the simulated features together on realistic screens, and
`examples/expo-modules` has a lab per native module.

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

Some libraries' platform branches are only look and feel: React Navigation picks its header, back button, tab bar
and fonts with `Platform.select`. Those can see the device's platform too, while still loading their web files, so
no native module is reached: their `react-native` is the app's, `process.env.EXPO_OS` is the device's platform, and
an image with `.ios` / `.android` variants (`back-icon@3x.ios.png`) loads the device's one. An override rule opts a
package in with `platform: 'device'`, or some of its files with `platform: { device: ['build/views/'] }`; the
config's `devicePlatform: ['@app/theme']` opts in a package at any version, such as a monorepo's own packages. It
is not the default, because many libraries use `Platform.OS === 'web'` to pick the only path that works in a
browser (gesture handler registers its web handlers that way). See `docs/device-platform-in-libraries.md`.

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
| `platform` | `'device'`, or `{ device: [paths] }`: the package (or those files, by path from its root; a path ending in `/` is a folder) sees the device's platform |

- **Versions** are matched per import, against the copy of the package that import reaches, so two installed
  versions can get different overrides. The first rule whose range matches applies. A package that has overrides but
  none for its installed version runs unchanged, with a warning in the terminal and in `web-sim doctor`.
- **Replacement files** are compiled as if they sat where the file they replace sits, so their relative and bare
  imports resolve from inside the package. `web-sim:original` imports the file being replaced, and `web-sim/runtime`
  the simulator's state. Keep no state in a replacement module: it can load twice (in Vite's pre-bundle, and as
  source). Shared state belongs on the shell, through `web-sim/runtime`.
- **Where they come from:** the project's `web-sim/overrides/` (or `overridesDir`), then `overrides` and `stub` in
  `web-sim.config.ts`, then plugins' overrides, then the built-in ones in `packages/web-sim/overrides/`. Project and config rules are tried
  first.
- Overrides are applied as Vite pre-bundles dependencies (`src/node/overrides/plugin.ts`). The pre-bundle is keyed
  by a hash of every override file, and the dev server restarts when one changes, so an edit takes effect on the next
  load.
- The Worklets Babel plugin (Reanimated 4) runs over dependencies as well as the app, as Metro's does
  (`src/node/worklets.ts`): a library calling `useAnimatedStyle(() => ...)` with no dependency array throws on the web
  without it. Only files that mention Reanimated, Worklets or a `'worklet'` directive go through Babel. `pnpm
  check:worklets` checks it.

Built in:

| Package | Override |
| --- | --- |
| `react-native-web` | The platform's system font as the fallback for every font family; presses that show at once and last 130ms, cancelled by a scroll or a gesture handler's gesture; opacity clamped as React Native clamps it; `flex: 0` as Yoga's, inflexible; `experimental_backgroundImage`; layout events when a view moves as well as resizes, at mount even at zero size, with a `target`, a paged list's pages measured from the list's content; iOS's clear button for a `TextInput`'s `clearButtonMode` |
| `react-native-gesture-handler` | A gesture that activates cancels the press under it, as on a device: a Pressable under a pan that starts after a long press (a sortable list's drag) or a swipe gets `onPressOut` and no `onPress` |
| `react-native-safe-area-context` | Insets from the simulated device, updated on rotation |
| `expo-status-bar` | Drives the drawn status bar (React Native's own `StatusBar` does too, through the `react-native` shim, and expo-router's native stack `statusBarStyle`). With no style, or React Native's `default`, iOS's bar follows the content under it, as `UIStatusBarStyleDefault` does since iOS 17; `light`, `dark` and expo-status-bar's `auto` (which follows the appearance) hold it |
| `expo-router` | `NativeTabs` drawn as iOS's floating tab bar or Android's Material navigation bar; its bundled React Navigation sees the device's platform, so stack headers, back buttons and tab bars are the iOS or Android ones; native stack screens presented as `modal` / `pageSheet` (iOS) and `formSheet` (with `sheetAllowedDetents`, `sheetGrabberVisible`, `sheetCornerRadius`) slide up as sheets over the dimmed screen under them, dismissed by dragging their top down; routes under the simulator's `base` |
| `expo-modules-core` | Drops type-only imports esbuild rejects |
| `expo-splash-screen` | The app's splash screen, held and hidden as the app asks |
| `expo-haptics` | Each haptic is an entry in the event log (`haptics.impact`, `haptics.notification`, `haptics.selection`, `haptics.android`); nothing shows on the device |
| `expo-tracking-transparency` | iOS's tracking prompt; granted without one on Android |
| `expo-store-review` | The App Store rating prompt, or Google Play's in-app review sheet |
| `expo-screen-orientation` | Locks rotate and hold the simulated device; orientation and lock reported from it; rotating in the shell fires the change listeners |
| `expo-navigation-bar` | Android: style and visibility drive the drawn navigation bar, with the visibility listener. iOS: nothing, as on the device |
| `expo-system-ui` | The root view's background colour, drawn behind the app and read back in hex |
| `expo-sharing` | The iOS share sheet or the Android sharesheet, with generic targets |
| `expo-sms` | A prefilled message compose sheet; `sent`/`cancelled` on iOS, `unknown` on Android |
| `expo-mail-composer` | A prefilled mail compose sheet, with drafts on iOS, instead of a `mailto:` link |
| `expo-device` | The simulated phone's brand, model, model ID, OS, build, memory, year class and CPU, from the device catalogue |
| `expo-constants` | `expoConfig` and `manifest` from the app's Expo config (`app.config.ts` or `app.json`); the device's status bar height, `platform` block, name and user agent |
| `expo-application` | The platform's bundle ID or package, version and build from the Expo config; Android ID, vendor ID and install time kept per app |
| `expo-symbols` | `SymbolView` drawn from Material Symbols, with common SF Symbol names mapped; weight, scale, hierarchical, palette and animations |
| `expo-glass-effect` | Liquid glass drawn with backdrop blur on iOS 26; a plain view on Android |
| `expo-mesh-gradient` | The mesh drawn as CSS radial gradients, one per point |
| `expo-video` | The module functions the web build leaves out (Picture in Picture support, the cache) |
| `expo-task-manager`, `expo-background-task` | Tasks register and are listed for the session; the OS never runs them |
| `@react-native-firebase/app` | The default app from the app's `GoogleService-Info.plist` / `google-services.json`, as the native SDK makes it |
| `react-native-pager-view` | Pages side by side, swiped by dragging and snapped, with the pager's events |
| `react-native-turbo-image` | Images as `<img>`, with fade-in, blur, monochrome and the load events |
| `react-native-share` | `open` and `shareSingle` show the platform's share sheet |
| `lottie-react-native` | A still stand-in that keeps the animation's timing (the web build needs `@lottiefiles/dotlottie-react`) |
| `@tiktok-for-business/react-native-sdk` | Calls answered and logged as `analytics.tiktok` events; nothing is sent |
| `@backpackapp-io/react-native-toast` | Drops a type re-exported as a value, which esbuild rejects |

Plugins' overrides are listed with their plugins, below.

### `react-native` itself

`react-native` resolves to `src/client/react-native/library.ts` (react-native-web, plus the internals native-only
libraries import at load, `BackHandler`, `PermissionsAndroid` answered from the permissions plugin, and a `StatusBar` that drives the shell) and, for app code, to `app.ts`,
which adds the device's `Platform`, `PixelRatio` and Android `StatusBar.currentHeight`. Deep imports such as
`react-native/Libraries/Utilities/codegenNativeComponent` get stand-ins from `deep.ts`, or a stub.

### Requests to other servers

A phone's requests go straight to the server, but a browser's cross-origin requests need the server's CORS headers,
which an API built for an app never sends. So the app's `fetch` and XHR to other origins go through the dev server
(`src/node/proxy.ts`), which makes them as the phone would: no `Origin`, every header the app sets (`Cookie` and
`User-Agent` too, which a page can't set), redirects followed with a cookie jar that sends back what servers set, and
React Native's user agent when the app sets none. `Set-Cookie` comes back readable on the response, as React Native's
fetch gives it. A host that can't be reached fails with React Native's `TypeError: Network request failed`, and the
reason is in the log. WebSockets to other servers go the same way, without the page's `Origin` and with the phone's
cookies and the headers React Native takes as the constructor's third argument (`{ headers }`), and are logged as
`network.websocket`. The cookie jar is kept in the app's `node_modules/.cache/web-sim/cookies.json`, so like a phone's
it outlives the app and the dev server. The cookie button in the toolbar lists it by domain and clears it, all of it
or one domain's, as do `web-sim run network cookies` and `web-sim run network clearCookies ['{"domain":"…"}']`; a
clear is logged as `network.cookies.cleared`. `proxy: false` in `web-sim.config.ts` turns it all off.

### Appearance

The app's `prefers-color-scheme` answers with the simulated appearance (`src/client/app/appDocument.ts`), so
`useColorScheme`, `Appearance` and `matchMedia` see it and update live, without a reload.

Unless the app pins one, as a native build would: an Expo app's iOS build always gets `UIUserInterfaceStyle` from
`ios.userInterfaceStyle`, then `userInterfaceStyle`, else `light`, and Android applies it only with `expo-system-ui`.
`Appearance.setColorScheme` pins it until the next launch. The pinned appearance is what the app sees, and what
iOS draws in the app's windows follows it too: the keyboard (unless the field sets `keyboardAppearance`), alerts,
the splash screen and the status bar's `auto`. Android's keyboard follows the device's setting.

The fonts a native build embeds load as the app's own, so they draw whether or not they're installed on the
computer (`src/node/fonts.ts`). They come from expo-font's config plugin, `UIAppFonts` in the iOS project's
`Info.plist`, and the Android project's `assets/fonts` and `ReactFontManager.addCustomFont` families, each named as
its platform names it: iOS by the family, PostScript and full names inside the file, Android by the file's name (or
the name an `addCustomFont` call gives). Fonts loaded with `useFonts` or `Font.loadAsync` go through expo-font's web
build as they are.

## Plugins

What a native module reads from the phone (its battery, its connection, where it is, what its camera sees) comes
from a **plugin**, not from the browser. A plugin keeps that state in the shell, shows it in a panel beside the
device, and lets the CLI change it, so a scenario (a low battery, offline, a walk across town) is set up by hand or
by a script, and reproduces.

```
packages/web-sim/plugins/battery/
  plugin.ts         definePlugin: name, packages, overrides, shell, app
  state.ts          the state's type and initial value, shared by both halves
  shell.tsx         defineShellPlugin: initialState, Panel, actions, statusBar
  overrides/expo-battery/{overrides.ts, ExpoBattery.ts}
```

- **`plugin.ts`** (Node) says what the plugin is made of. `packages` decides when it's active: its panel shows only
  when the app has one of them installed. `app` is a module run in the app's window before the app, for what no
  package override reaches (the network plugin wraps `fetch` there).
- **`shell.tsx`** (the shell) default-exports `defineShellPlugin` from `web-sim/shell`: the `initialState` (plain
  JSON, kept per app in localStorage), the `Panel` (built from `web-sim/shell`'s `Field`, `Slider`, `Toggle`,
  `Segmented`, `Select`, `TextField`, `NumberField`, `Button`, `IconButton`, `FileButton`, `Row`, `Section`, `List`, `ListItem`, `Tree`, `Thumbnails`, `ImagePreview`, `Copyable`, `CodeBlock`, `Log`, `Progress`, `Readout`), named `actions` the
  panel and CLI run, `statusBar` items (battery, connection, airplane mode), `screen` effects (a CSS filter on the
  drawn screen, or blocking its input, as brightness and auto-lock do), `onPress` for presses on the screen, and
  `setup` for timers.
- **Drawing on the screen**: a shell module can export an `Overlay` beside its `Panel`. It's drawn inside the
  device's screen, over the app and under the system bars and dialogs, with the plugin's `state`, `context` and
  `run`, and the `device`, `orientation`, `screen` size and `insets`. It takes no presses itself; what it draws sets
  `pointer-events: auto` to, and should `preventDefault` on `mousedown` so the app's field keeps its focus. The
  keyboard is one.
- **Overrides** read and change the same state through `plugin(id, fallback)` from `web-sim/runtime`: `get()`,
  `set(patch)`, `watch((next, previous) => ...)` for listeners, `use()` in components, and `emit` / `on` for events
  that aren't state (a shake, a scanned barcode). An override's relative imports find files beside it first, so it
  can import the plugin's `state.ts`.
- **Time**: the phone's clock is the clock plugin's, so a plugin reads it with `phoneNow()` from `web-sim/runtime`
  (and `phoneTimeZone()`), never `Date.now()` in the shell, which is the computer's. A time the shell and the app
  both compare (a shake's end, the screen's last press) is real time: `realNow()`, which the clock leaves alone.
- **The CLI** drives the open simulator tab through the dev server:

  ```sh
  web-sim plugins                                  # loaded plugins, their actions and state
  web-sim state network
  web-sim set battery level=0.15 power=charging    # values parse as JSON when they can
  web-sim set sim device=pixel-9 appearance=dark   # 'sim' is the simulator itself
  web-sim run battery animate '{"to":0.05,"seconds":5}'
  web-sim run clock set '{"time":"2026-12-25T08:00"}'   # in the phone's time zone
  web-sim run clock advance '{"hours":1}'
  ```

  It posts to `/__web-sim/control`, which relays over Vite's websocket to the tab used last (`src/node/control.ts`,
  `src/client/shell/control.ts`). Tests can post there directly.
- **The event log** records what happens in the simulator: launches, device and orientation changes, dialogs and
  their answers, banners, every plugin state change and action (debug level), the app's network requests, its
  console and uncaught errors, and every CLI command. Each event says who caused it (`app`, `user`, `cli`, `system`)
  and, for what a command or action changed, which one (`cause`). The dev server keeps it, in memory and in
  `node_modules/.cache/web-sim/<port>/events.jsonl`, so it outlives the tab:

  ```sh
  web-sim logs                                     # the newest 50, debug left out
  web-sim logs network --where 'status>=400'       # a kind glob; naming one shows debug too
  web-sim logs console --run current               # the app's console since its last launch
  web-sim logs --span cli-3-mx5nxvl2               # a command or request and everything it caused
  web-sim logs -f --json                           # follow, one JSON event per line
  web-sim run notifications push '{"title":"Hi"}' && web-sim wait ui.banner.shown   # exits 1 after --timeout
  ```

  In the browser, the scroll button in the toolbar opens the log in a column left of the phone, with the same filters,
  a request's or a dialog's events folded into one row, and a row's full events opening under it.

  Overrides log with `log(kind, summary, data?)` from `web-sim/runtime`, or `plugin(id).log(...)`; plugin actions
  and setup with `context.log(...)`. A plugin's `logState` sets the level of its state changes (or `false`), and
  `logIgnore` leaves out keys that change many times a second. Network bodies are kept only with the network
  panel's "Log bodies" (`web-sim set network captureBodies=true`); credentials in headers never are. The design is in
  [docs/event-log.md](docs/event-log.md).
- **Your own plugins** go in `web-sim.config.ts`: `plugins: [definePlugin({...})]`, paths relative to the config.
  One named like a built-in replaces it; `disablePlugins: ['battery']` leaves one out.

Built in:

| Plugin | Panel | Drives |
| --- | --- | --- |
| `battery` | Level, unplugged / charging / full, Low Power Mode, Android battery optimisation. In every app, since the status bar draws the battery | `expo-battery` and its listeners; the status bar's battery. Action `animate {to, seconds}` |
| `network` | Wi-Fi / cellular / none, internet reachable, airplane mode, latency, IP address, log bodies | `expo-network` and its listener; the status bar; the app's `fetch` and XHR fail offline and wait out the latency, and are logged (`network.request`, `.response`, `.failed`); cross-origin requests go through the dev server's proxy (below). Actions `offline`, `online` |
| `brightness` | System level, Android automatic / manual, the level the app set, the screen's level | `expo-brightness` and its listener; dims the drawn screen; the app's Android window brightness lasts until it restarts or restores it. Action `restore` |
| `keep-awake` | Whether the app keeps the screen awake and its tags, auto-lock (never to 5 min), screen on / dimmed / off | `expo-keep-awake` without the browser's Wake Lock; with no tag held, the screen dims at the timeout then goes black until a press. Actions `wake`, `lock` |
| `home-indicator` (iOS) | Whether the app asks for it auto-hidden, mode (as the app asks, always visible, auto-hide, hidden), shown now | The native stack's `autoHideHomeIndicator` (expo-router, the deepest focused stack decides): the indicator fades 3 s after a touch and comes back on the next. Its colour follows the content under it (`ui.homeIndicator.color`). `web-sim set home-indicator mode=auto-hide`; action `reveal` |
| `location` | Location services, preset places (Apple Park, Googleplex, six cities), latitude, longitude, accuracy, altitude, heading, speed, a route player (walk, city drive, freeway) with progress | `expo-location`'s fixes, `watchPositionAsync` (`distanceInterval`, Android `timeInterval`), `watchHeadingAsync`, services disabled errors, geocoding from the presets. Actions `goTo {latitude, longitude, speed?}`, `route {points, speed, loop?} \| {preset}`, `pause`, `resume`, `stop` |
| `motion` | Pitch, roll and heading (with the shell's rotation), shake, walk, steps today, pressure and altitude, light (Android), live readings | `expo-sensors`: accelerometer, gyroscope, magnetometer, device motion, barometer, light sensor, pedometer and its watch. Actions `shake`, `walk {seconds}`, `stop`, `steps {count}` |
| `biometrics` | Enrolled, Face ID / Touch ID / fingerprint, next scan ask / match / fail, the open prompt, recent requests | `expo-local-authentication`; Face ID asks its permission first. Actions `match`, `fail`, `cancel` |
| `camera` | Back and front feeds (drawn scenes or an image), the barcode in view and its type, auto-scan, torch and flash | `expo-camera`'s preview, pictures and scanner, without `getUserMedia`; the image picker's and a WebView file input's camera. Action `scan {data?, type?}` |
| `photos` | The library's photos and albums, added from the computer; what the app saves | `expo-image-picker`'s system picker and `expo-media-library`, and a WebView's file inputs. Actions `add`, `remove`, `add-album`, `remove-album` |
| `contacts` | The address book, edited in place | `expo-contacts`, current and legacy APIs; the app's changes show in the panel. Actions `add`, `update`, `remove` |
| `calendar` | Calendars and events around today | `expo-calendar`, calendars, events and reminders. Actions `add`, `update`, `remove` |
| `notifications` | Scheduled and delivered notifications, the badge, push tokens, a remote push composer | `expo-notifications`: timers, banners per `setNotificationHandler`, listeners, categories, Android channels. Actions `push {title, body, data?, badge?}`, `fire`, `fireAll`, `cancel`, `dismiss`, `clearBadge` |
| `clipboard` | The phone's pasteboard (text, HTML, image, URL), iOS's paste prompt | `expo-clipboard` and its listener, never the computer's clipboard unless asked. Actions `copy {text}`, `clear`, `pasteFromComputer`, `copyToComputer` |
| `locale` | Languages, region, time zone, 12 / 24-hour clock, measurement system, temperature unit, first weekday | `expo-localization`, `useLocales` and `useCalendars`; the app's `Date` and `Intl` follow the time zone and language |
| `clock` | The phone's date and time, set from a picker; freeze and resume, +1 hour, +1 day, speed (1× to 3600×), reset to real time | The app's `Date.now()`, `new Date()` and `Date()`, with the locale plugin's time zone; the status bar's time, in the phone's zone and 12 / 24-hour clock; notification triggers (a date the clock jumps past fires) and the calendar's today. Timers, `performance.now` and animation frames keep real time. Actions `set {time}` (ms, or ISO; without an offset, in the phone's zone), `advance {ms?, seconds?, minutes?, hours?, days?}`, `freeze`, `resume`, `rate {rate}`, `reset` |
| `storage` | The keychain's items, the app's files and its localStorage (AsyncStorage, MMKV on web), browsed and edited; the toolbar's reset (broom), which stops the app, clears the ticked stores and launches it again, as deleting and reinstalling it does | `expo-secure-store` and `expo-file-system` (File/Directory and legacy). Actions `setSecureItem`, `deleteSecureItem`, `writeFile`, `readFile`, `deleteFile`, `localStorage`, `setLocalStorage`, `deleteLocalStorage`, `clear`, and `reset` (`{"only": [...]}` of `secureStore`, `files`, `localStorage`, `databases`, `cookies`, `permissions`; all without it), logged as `storage.reset` |
| `permissions` | Each permission the app's packages ask for: not asked / granted / denied | Every module's permission checks and prompts. Actions `reset`, `grantAll` |
| `keyboard` | Show on focus (off is a hardware keyboard), suggestions, Android number row, typing speed; the focused field and keyboard; Type and Dismiss | The on-screen keyboard over the app when a field focuses: iOS 26 or Gboard, light and dark, portrait and landscape; the computer's keys light the matching key. React Native's `Keyboard` events (iOS `Will`/`Did`, Android `Did`), `dismiss`, `isVisible`, `metrics`, `KeyboardAvoidingView`, ScrollView `keyboardShouldPersistTaps`, `react-native-keyboard-controller`. Actions `type {text, speed?}`, `dismiss`, `press {key}` |
| `webview` | None yet | `react-native-webview`: the library's own iOS or Android `WebView` over a native view whose page runs in a headless Chrome on the dev server and is streamed in (below) |

### WebViews

A WebView's page can't be an iframe: most sites refuse to be framed, and a cross-origin frame is closed to the app
(no injected JavaScript, no bridge, no say over navigations). So each WebView's page runs in a headless Chrome on the
dev server (`plugins/webview/host.ts`), at its own origin, and the DevTools screencast streams it into the WebView's
box as JPEG frames at 60 fps while it moves, then one lossless frame at the phone's resolution once it is still; touches, the wheel and the computer's keys
go back to it. The page sees the phone's WebView: the box's size, the device's pixel ratio, a touch screen, the
platform WebView's user agent (WKWebView's, or Android System WebView's with `; wv`) and the app's appearance.

The library's JavaScript runs as on the phone; only its native view and module are web-sim's
(`plugins/webview/overrides/react-native-webview/`), so props and events behave as on each platform: `source` (a URI
with headers, method and body; HTML with or without `baseUrl`), `injectedJavaScript` (at document end on iOS, after
load on Android) and `injectedJavaScriptBeforeContentLoaded`, `injectedJavaScriptObject`,
`window.ReactNativeWebView.postMessage` and `onMessage`, `postMessage` (to `window` on iOS, `document` on Android),
`injectJavaScript`, `onShouldStartLoadWithRequest` and `originWhitelist` (a `tel:` link goes to `Linking`), the load
events and `onNavigationStateChange`, `onError` with each platform's error codes, `onHttpError`, `goBack` /
`goForward` / `reload` / `stopLoading`, `userAgent` and `applicationNameForUserAgent`, `incognito`, and `window.open`
(`onOpenWindow`; else this WebView on iOS, `Linking` on Android). The page's `alert`, `confirm` and `prompt` are the
system's alert. A text field in the page brings up the drawn keyboard, as an app field does, and scrolls clear of
it; a `<select>` opens an action sheet of its options; a file input picks from the photos plugin's library or takes a
photo with the camera plugin's feed; a date, time or colour input asks for its value in an alert. Chrome is the one installed on the computer, opened with the first WebView and closed a minute after
the last; its profile, with the WebViews' cookies, is kept in `node_modules/.cache/web-sim/webview-<port>`. The page
runs in Blink on both platforms, not WebKit on iOS, and has no sound. `docs/webview.md` has what is still to come.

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
  host: 'localhost',
  allowedHosts: ['sim.example.com'],
  base: '/',
})
```

tsconfig `paths` become aliases, and `EXPO_PUBLIC_` variables come from the `.env` files. `require('./image.png')`
in app code becomes an import of the asset's URL.

### Behind a proxy, or from another computer

The dev server listens on `localhost`, which only this computer reaches, and answers only requests addressed to
`localhost` or an IP address: Vite turns any other host name away with 403 "Blocked request", so that a web page
can't reach the server by pointing a name of its own at this computer. To reach it another way, say where it listens
and which names it answers to:

```sh
web-sim dev --host 0.0.0.0                                  # every interface, by IP address
web-sim dev --allowed-hosts sim.example.com                 # a reverse proxy that forwards Host: sim.example.com
web-sim dev --host 0.0.0.0 --allowed-hosts .example.com     # a domain and its subdomains
```

`host` and `allowedHosts` in `web-sim.config.ts` do the same; the flags win. They are Vite's `server.host` and
`server.allowedHosts`. The terminal lists every address it listens on. A proxy also has to pass on WebSocket
upgrades: Vite's hot reload, the CLI's control channel and the app's proxied sockets use them. The CLI's own commands
(`web-sim logs`, `set`, `run`) still reach the server at `localhost`, so they work while it listens there or on every
interface.

For a proxy that forwards one path prefix, serve under it with `--base /p/abc/` (`base` in the config, Vite's
`base`). The proxy forwards the path as it is, prefix included. Everything the browser loads is then under the
prefix: the shell, the app's frame, the app's assets and fonts, hot reload's socket and the simulator's own endpoints
(`__web-sim/events`, `control`, `cookies`, `proxy` and the sockets). The app's routes are its own: the frame's URL is
`/p/abc/home`, and expo-router, given the base as its `EXPO_BASE_URL`, sees `/home` and keeps the prefix on the paths
it navigates to. The root redirects to the base. The simulator's endpoints also answer at the root, where the CLI
reaches them.

## Static builds

`web-sim build` writes the simulator and the app as a static site: an `index.html` and its assets, which any static
file server hosts with no dev server behind it, to share a version of an app.

```sh
web-sim build                                   # dist/web-sim, on the default device
web-sim build --out site --device pixel-9       # Android: a build resolves app files for one platform
web-sim build --base /p/abc/                    # hosted under a path
```

It is the dev server's simulator, frozen for one platform: the app's code is resolved, overridden and compiled as
`web-sim dev` does it, in development mode, so it draws and behaves the same, and the shell offers the devices of the
build's platform. The site is one page at the base. The shell opens the app there and hands it the path it was on,
so a host needs no rewrites, and a reload comes back to the same screen.

What needs the dev server is left out: the toolbar's cookie jar and log, and `web-sim set`, `run`, `logs` and `wait`.
The app's requests to other servers go straight from the browser, so they need the server's CORS headers, and its
WebSockets carry no headers of their own. A WebView shows nothing, because its page runs in the dev server's Chrome.
The plugins' panels and actions work, with their state kept in the browser.

## Devices

Each device is data (`src/devices/types.ts`): the screen in points, pixel ratio, corner radius, cutout (Dynamic
Island, notch, punch-hole or none), insets per orientation, status bar height, navigation (home indicator, home
button, gesture bar, three buttons), and the frame's bezel and colour. Frames are drawn in CSS, not images.

**Resizable devices** (`iphone-resizable`, `android-resizable`) work like Chrome's responsive mode: drag the
device's right edge, bottom edge or corner, or type a size in the toolbar (arrow keys step by 1, shift by 10). The
size is kept per device, and `web-sim set sim width=430 height=700` sets it from the CLI. A config device becomes
resizable with `resizable: { min, max }`.

**Pop out** (the toolbar's picture-in-picture button) moves the phone into its own always-on-top window, like a
native simulator's, using Chromium's Document Picture-in-Picture (a plain popup window elsewhere). The toolbar and
panels stay in the tab and drive it as before; the window resizes to the device and orientation, and closing it
brings the phone back. The app reloads on each move, at the screen it was on, since a frame that changes window
starts over.

## Layout fuzzing

`pnpm fuzz:layout` lays out random view trees with Yoga, as React Native does, and in the simulator in headless
Chrome, and shrinks each difference to a minimal case. Its saved cases are the layout regression tests:
`pnpm fuzz:layout --cases-only`. See `packages/layout-fuzz/README.md`, and `docs/layout-fuzz.md` for what it has found.
