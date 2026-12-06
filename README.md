# web-sim

A simulator for React Native and Expo apps that runs in a Chrome tab. Your app runs inside a drawn iPhone or Android
phone, with the device's screen size, safe areas, status bar, notch or Dynamic Island, keyboard, rotation and dark
mode. Your code sees the phone it's on: `Platform.OS` is `ios` or `android`, and `.ios.tsx` / `.android.tsx` files
load as they would on the device.

Beside the phone, panels let you set what the phone would report, such as the battery, network, location, camera,
photos, notifications and clock. Everything you can do in a panel you can also do from the command line, so a
scenario can be scripted.

## Quick start

In your app's directory:

```sh
pnpm dlx --allow-build=esbuild @a16n/web-sim dev
```

Then open http://localhost:5310 in Chrome.

You need:

- **Node 22.18 or later.**
- **Chrome**, or another Chromium browser. WebViews also need Chrome installed on the computer.
- **An Expo or React Native app with `react-native-web` and `react-dom` installed.** Expo's templates already have
  them; otherwise run `npx expo install react-native-web react-dom`. web-sim uses your app's copies of React,
  react-native-web and Expo.

`--allow-build=esbuild` answers a question pnpm 11 asks before running esbuild's install script; web-sim works
either way. Use `--port <n>` to run on another port, and `--root <dir>` to point at an app in another directory.

### Installing it in the app

`pnpm dlx` runs the latest version each time (pnpm caches it for a day). To pin a version instead, add it to the app
under the name `web-sim`:

```sh
pnpm add -D web-sim@npm:@a16n/web-sim
pnpm web-sim dev
```

### Check your dependencies

```sh
pnpm dlx @a16n/web-sim doctor
```

`doctor` lists each of the app's dependencies and how it runs in the simulator: supported out of the box, works
through its own web build, or a native module with nothing for the web, which you'll need to stub (see
[Configuration](#configuration)).

## Using the simulator

The toolbar above the phone:

- **Device**: pick an iPhone or Android phone. Switching between iOS and Android reloads the app with that platform's
  files.
- **Rotate** between portrait and landscape. It's disabled while the app locks the orientation.
- **Light / dark mode**.
- **Back** (Android only): the system back button.
- **Reset permissions**: every permission goes back to not asked.
- **Reload app**.
- **Pop out** the phone into its own always-on-top window, like a native simulator. The toolbar and panels stay in
  the tab.
- **Show / hide panels**.
- **Reset app** (broom): clears the app's stored data and launches it again, as deleting and reinstalling it would.
  You choose which stores to clear: keychain, files, localStorage, databases, cookies, permissions.
- **Cookies**: the cookies servers have set for the app, by domain, and clearing them.
- **Log**: the event log, in a column beside the phone (see [The event log](#the-event-log)).

The app's own state lasts across reloads, as it would on a phone: storage, cookies, permissions and each panel's
settings are kept per app.

### Devices

| ID | Device |
| --- | --- |
| `iphone-17-pro` | iPhone 17 Pro |
| `iphone-17-pro-max` | iPhone 17 Pro Max |
| `iphone-se` | iPhone SE, with a home button |
| `pixel-9` | Pixel 9, gesture navigation |
| `pixel-9-buttons` | Pixel 9, three-button navigation |
| `galaxy-s25` | Galaxy S25 |
| `iphone-resizable` | An iPhone of any size |
| `android-resizable` | An Android phone of any size |

`web-sim devices` lists them with their sizes. The resizable devices work like Chrome's responsive mode: drag the
phone's right or bottom edge or its corner, or type a size in the toolbar.

You can add your own devices in the [config](#configuration).

### The keyboard

Focusing a text field brings up a drawn iOS or Android keyboard over the app, in light or dark, and React Native's
`Keyboard` events, `KeyboardAvoidingView` and `react-native-keyboard-controller` respond to it. Type on your computer's
keyboard and the matching keys light up. Turn the on-screen keyboard off in the keyboard panel to act as if a
hardware keyboard is attached.

### System UI

`Alert`, `ActionSheetIOS`, permission prompts, notification banners, share sheets, the photo picker, the camera,
biometric prompts and the App Store / Play review prompt are drawn as the platform draws them, in the phone.

## What your app sees

A few things work differently from a plain web build, so the app behaves as it does on a phone:

- **The device's platform.** `Platform.OS`, `Platform.select` and `process.env.EXPO_OS` report `ios` or `android` in
  your own code, and platform-specific files resolve as on the device: `.ios.tsx`, then `.native.tsx`, then `.tsx`,
  then `.web.tsx`. Libraries in `node_modules` still run their web builds. If your app's `.web.tsx` files are the
  ones you want to see, set `resolveNativeFiles: false`.
- **Requests to other servers aren't blocked by CORS.** The app's `fetch`, XHR and WebSocket requests to other
  origins go through the dev server, which sends them as a phone would: with no `Origin`, with every header the app
  sets (including `Cookie` and `User-Agent`), and with a cookie jar that lasts across restarts. Set `proxy: false` to
  turn this off.
- **Dark mode.** `useColorScheme`, `Appearance` and CSS `prefers-color-scheme` follow the toolbar's appearance and
  update live. As in a native build, an Expo app that sets `userInterfaceStyle` is held to it.
- **Fonts** that a native build embeds (through expo-font's config plugin, the iOS `Info.plist` or Android's
  `assets/fonts`) load under the names each platform gives them.
- **Your project setup.** tsconfig `paths` work as import aliases, `EXPO_PUBLIC_` variables come from your `.env`
  files, and `require('./image.png')` works. An `expo-router` app is found on its own; for other apps, web-sim looks
  for `index.tsx`, `index.ts`, `index.js`, `App.tsx` or `App.js`, or the `main` in `package.json`.

### What's not the same as a device

The app runs on react-native-web, in Chrome. Layout and touches are made to match React Native closely, but it is
not the native renderer, so check pixel-exact details on a real device. A native module that has no web build and no
built-in support won't run (`doctor` lists these), and you can stub it.

## Simulating the phone

Each panel beside the phone sets what a native module reads from the phone, and shows what the app did with it. A
panel appears when the app has one of the packages it drives installed; battery, network, clock, locale, storage
and a few others always show.

| Panel | What you can do | Drives |
| --- | --- | --- |
| Battery | Level, charging, Low Power Mode | `expo-battery`, the status bar |
| Network | Wi-Fi, cellular or offline, airplane mode, added latency | `expo-network`, the status bar, the app's requests |
| Location | Pick a place, enter coordinates, or play a walk or drive along a route | `expo-location` |
| Motion | Tilt, shake, walk, step count, pressure, light | `expo-sensors` |
| Camera | Front and back feeds (a drawn scene or your own image), a barcode to scan, torch | `expo-camera`, the image picker's camera |
| Photos | The photo library and albums, filled from your computer | `expo-image-picker`, `expo-media-library` |
| Contacts | The address book | `expo-contacts` |
| Calendar | Calendars, events and reminders | `expo-calendar` |
| Notifications | Scheduled and delivered notifications, the badge, sending a push | `expo-notifications` |
| Biometrics | Face ID, Touch ID or fingerprint, enrolled or not, whether the next scan matches | `expo-local-authentication` |
| Clipboard | The phone's clipboard, separate from your computer's | `expo-clipboard` |
| Locale | Language, region, time zone, 12/24-hour clock, units | `expo-localization`, `Date` and `Intl` |
| Clock | Set the phone's date and time, freeze it, or speed it up | `Date`, the status bar, notification triggers |
| Brightness | Screen brightness | `expo-brightness`, dims the drawn screen |
| Keep awake | Auto-lock timeout, whether the app holds the screen on | `expo-keep-awake` |
| Home indicator (iOS) | Auto-hide the home indicator | expo-router's `autoHideHomeIndicator` |
| Storage | Browse and edit the keychain, the app's files and localStorage | `expo-secure-store`, `expo-file-system`, AsyncStorage, MMKV |
| Permissions | Each permission the app asks for: not asked, granted or denied | Every module's permission checks and prompts |
| Keyboard | On-screen keyboard on or off, suggestions, typing speed | React Native's `Keyboard` |

### Supported libraries

Most libraries that support the web just work. These are changed to behave as they do on a phone:

- **Expo:** `expo-router` (including `NativeTabs`, native headers and sheets drawn per platform), `expo-status-bar`,
  `expo-splash-screen`, `expo-haptics` (logged), `expo-screen-orientation`, `expo-navigation-bar`, `expo-system-ui`,
  `expo-sharing`, `expo-sms`, `expo-mail-composer`, `expo-device`, `expo-constants`, `expo-application`,
  `expo-symbols`, `expo-glass-effect`, `expo-mesh-gradient`, `expo-video`, `expo-tracking-transparency`,
  `expo-store-review`, `expo-task-manager`, `expo-background-task`, plus every package in the panels above.
- **Others:** `react-native-safe-area-context`, `react-native-gesture-handler`, `react-native-reanimated`,
  `react-native-webview`, `react-native-pager-view`, `react-native-share`, `react-native-turbo-image`,
  `lottie-react-native` (a still frame), `@react-native-firebase/app`.

Overrides target the versions they were tested with. A supported library at a version outside that range runs
unchanged, with a warning in the terminal and in `doctor`.

### WebViews

`react-native-webview` works with any site, including ones that refuse to be framed. The page runs in your installed
Chrome and is streamed into the WebView, so injected JavaScript, `postMessage` and `onMessage`, navigation events and
`onShouldStartLoadWithRequest` all behave as on each platform. Text fields in the page bring up the drawn keyboard,
and file inputs pick from the photos panel. The page runs in Chrome's engine on both platforms (not WebKit on iOS)
and has no sound.

## Scripting from the command line

With `web-sim dev` running and the simulator open in a tab, the CLI can read and change anything a panel can:

```sh
web-sim plugins                                   # the panels, their actions and state
web-sim state battery                             # one panel's state
web-sim set battery level=0.15 power=charging     # change it
web-sim set sim device=pixel-9 appearance=dark    # 'sim' is the simulator: device, orientation, appearance, size
web-sim run network offline                       # run an action
web-sim run clock set '{"time":"2026-12-25T08:00"}'
web-sim run notifications push '{"title":"Hi","body":"From the CLI"}'
```

Values parse as JSON when they can. Commands go to the tab you used last. If the dev server isn't on 5310, pass
`--port`. Without web-sim installed in the app, run these as `pnpm dlx @a16n/web-sim <command>`. `web-sim --help` lists every command and option.

### The event log

The dev server records what happens in the simulator: launches, device changes, dialogs and how they were answered,
notification banners, panel changes, the app's network requests, its console output and errors, and every CLI
command. It's kept after the tab closes.

```sh
web-sim logs                                      # the newest 50 events
web-sim logs network --where 'status>=400'        # failed requests
web-sim logs console --run current                # the console since the app last launched
web-sim logs -f --json                            # follow, one JSON event per line
web-sim run notifications push '{"title":"Hi"}' && web-sim wait ui.banner.shown
```

`wait` exits 0 when a matching event arrives, or 1 after `--timeout` (10 seconds by default), which makes it useful
in test scripts. The Log button in the toolbar shows the same events in the browser. Request and response bodies are
recorded only when you turn on "Log bodies" in the network panel.

## Configuration

Everything works without a config. To change things, add `web-sim.config.ts` to the app's root:

```ts
import { defineConfig } from 'web-sim'

export default defineConfig({
  port: 5310,
  defaultDevice: 'pixel-9',
  stub: ['react-native-purchases'],   // native-only packages to replace with no-ops
})
```

You don't need web-sim installed to import from `'web-sim'` here.

| Option | |
| --- | --- |
| `port` | The dev server's port. Default 5310. |
| `defaultDevice` | The device a new tab starts on. |
| `stub` | Packages to replace with a stub where every call does nothing. Use it for native modules `doctor` says can't run. |
| `devices` | More devices, added to the built-in ones. The `Device` type, exported from `web-sim`, describes the fields. Add `resizable: { min, max }` to make one resizable. |
| `appRoot` | The expo-router routes directory, if it isn't `src/app` or `app`. |
| `entry` | For apps without expo-router: the file that registers the app or default-exports its root component. |
| `resolveNativeFiles` | `false` to load `.web.tsx` files in your code instead of `.ios.tsx` / `.android.tsx`. Default `true`. |
| `proxy` | `false` to send cross-origin requests straight from the browser, with CORS. Default `true`. |
| `devicePlatform` | Packages that should see the phone's platform instead of `web`, such as your own packages in a monorepo. |
| `disablePlugins` | Built-in panels to leave out, by name, such as `['location']`. |
| `babelPlugins` | Babel plugins for your app's code. |
| `vite` | Merged into the Vite config. |
| `overrides`, `overridesDir`, `plugins` | Your own overrides and panels (below). |

## Extending web-sim

### Your own overrides

When a library does something on the web that it wouldn't on a phone, an override changes it. Put one folder per
package in your app's `web-sim/overrides/` with an `overrides.ts`:

```ts
// web-sim/overrides/some-native-lib/overrides.ts
import { defineOverrides } from 'web-sim'

export default defineOverrides('some-native-lib', [
  {
    versions: '>=2 <3',
    files: { 'lib/module/NativeThing.web.js': './NativeThing.ts' },
  },
])
```

A rule can `replace` the package's entry point, replace some of its `files`, `patch` its source, `stub` it out, or let
it see the device's `platform`. Your overrides are tried before the built-in ones. See
[docs/architecture.md](docs/architecture.md#overrides) for the details, and
[docs/device-platform-in-libraries.md](docs/device-platform-in-libraries.md) for when a library should see the
device's platform.

### Your own panels

A plugin adds a panel, a state the app's overrides read, and actions the CLI can run. Add yours to the config with
`plugins: [definePlugin({...})]`; one with a built-in's name replaces it. The built-in ones in
[`packages/web-sim/plugins`](packages/web-sim/plugins) are the best examples, and
[docs/architecture.md](docs/architecture.md#plugins) describes the API.

## Developing web-sim

```sh
pnpm install
pnpm example      # the Expo template in examples/expo-default, on http://localhost:5310
pnpm showcase     # examples/showcase, a sample app that uses the simulated features, on :5312
pnpm typecheck
```

`examples/expo-modules` has a screen per native module. How web-sim works is in
[docs/architecture.md](docs/architecture.md), and publishing in [docs/publishing.md](docs/publishing.md). Every push
to `main` that changes `packages/web-sim` publishes a new version to npm.
