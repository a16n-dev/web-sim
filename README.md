# web-sim

Run your React Native or Expo app on a simulated iPhone or Android phone in your browser, with no Xcode or Android
Studio needed.

## Quick start

In your app's directory:

```sh
pnpm dlx --allow-build=esbuild @a16n/web-sim dev
```

Then open http://localhost:5310 in Chrome.

You need Node 22.18 or later, and `react-native-web` and `react-dom` installed in the app (Expo's templates already
have them; otherwise `npx expo install react-native-web react-dom`).

Options: `--port <n>` for another port, `--root <dir>` for an app in another directory.

To pin a version instead of always running the latest, install it in the app:

```sh
pnpm add -D web-sim@npm:@a16n/web-sim
pnpm web-sim dev
```

### Check your dependencies

```sh
pnpm dlx @a16n/web-sim doctor
```

`doctor` shows how each of the app's dependencies runs in the simulator, and which native modules won't run. Those
you can [stub](#configuration).

## Using the simulator

The toolbar lets you switch device, rotate, toggle dark mode, reload the app, take a screenshot, reset its data, pop
the phone out into its own window, and open the event log.

Screenshots are PNGs at the device's resolution (3x on an iPhone 17 Pro), in the phone's frame. Option-click (Alt on
Windows and Linux) for the screen alone.

The panels beside the phone set what the phone reports to your app:

| Panel | |
| --- | --- |
| Battery | Level, charging, Low Power Mode |
| Network | Wi-Fi, cellular or offline, latency |
| Location | A place, coordinates, or a route to walk or drive |
| Motion | Tilt, shake, steps |
| Camera | The camera feed and barcodes to scan |
| Photos | The photo library |
| Contacts | The address book |
| Calendar | Calendars and events |
| Notifications | Scheduled and delivered notifications, sending a push |
| Biometrics | Face ID, Touch ID or fingerprint, and whether the next scan matches |
| Clipboard | The phone's clipboard |
| Locale | Language, region, time zone |
| Clock | The phone's date and time |
| Brightness, Keep awake | Screen brightness and auto-lock |
| Storage | The app's keychain, files and localStorage |
| Permissions | Granted, denied or not asked, per permission |
| Keyboard | The on-screen keyboard |

A panel shows up when the app uses a package it drives (`expo-battery`, `expo-location` and so on).

### Devices

`iphone-17-pro`, `iphone-17-pro-max`, `iphone-se`, `pixel-9`, `pixel-9-buttons` (three-button navigation),
`galaxy-s25`, and `iphone-resizable` / `android-resizable`, which you can drag to any size. You can add your own in
the [config](#configuration).

## Supported libraries

Libraries that support the web generally work. These also behave as they do on a phone:

- **Expo:** `expo-router` (including native tabs, headers and sheets), `expo-status-bar`, `expo-splash-screen`,
  `expo-haptics`, `expo-screen-orientation`, `expo-navigation-bar`, `expo-system-ui`, `expo-sharing`, `expo-sms`,
  `expo-mail-composer`, `expo-device`, `expo-constants`, `expo-application`, `expo-symbols`, `expo-glass-effect`,
  `expo-mesh-gradient`, `expo-video`, `expo-tracking-transparency`, `expo-store-review`, `expo-task-manager`,
  `expo-background-task`, and the packages the panels drive.
- **Others:** `react-native-safe-area-context`, `react-native-gesture-handler`, `react-native-reanimated`,
  `react-native-webview`, `react-native-pager-view`, `react-native-share`, `react-native-turbo-image`,
  `lottie-react-native`, `@react-native-firebase/app`.

`Alert`, action sheets, permission prompts and the keyboard are drawn as each platform draws them.

## Good to know

- **Platform code works.** In your app's code, `Platform.OS` is `ios` or `android`, and `.ios.tsx` / `.android.tsx`
  files load. Switching between an iPhone and an Android device reloads the app.
- **No CORS errors.** Requests to your API go through the dev server, as a phone would send them.
- **tsconfig paths and `EXPO_PUBLIC_` variables** from `.env` files work.
- **It's not a real device.** The app runs on react-native-web, so check pixel-perfect details on a phone.
- **WebViews** need Chrome installed, and run Chrome's engine on iOS too.

## Scripting from the command line

While `web-sim dev` is running, the CLI can do anything the panels can:

```sh
web-sim set battery level=0.15
web-sim set sim device=pixel-9 appearance=dark
web-sim run network offline
web-sim run clock set '{"time":"2026-12-25T08:00"}'
web-sim run notifications push '{"title":"Hi"}'
web-sim screenshot home.png              # add --frameless for the screen alone
web-sim plugins          # every panel, its actions and state
```

Without web-sim installed in the app, run these as `pnpm dlx @a16n/web-sim <command>`.

### The event log

The dev server logs what happens in the app: network requests, console output, errors, dialogs, notifications and
more.

```sh
web-sim logs                                 # recent events
web-sim logs network --where 'status>=400'   # failed requests
web-sim logs -f                              # follow
web-sim wait ui.banner.shown                 # exit 0 when it happens, 1 after a timeout
```

`web-sim --help` lists every command and option.

## Configuration

Optional. Add `web-sim.config.ts` to the app's root:

```ts
import { defineConfig } from 'web-sim'

export default defineConfig({
  port: 5310,
  defaultDevice: 'pixel-9',
  stub: ['react-native-purchases'],
})
```

| Option | |
| --- | --- |
| `port` | Default 5310. |
| `defaultDevice` | The device a new tab starts on. |
| `stub` | Native-only packages to replace with no-ops. |
| `devices` | Extra devices. |
| `appRoot` | The expo-router routes directory, if it isn't `src/app` or `app`. |
| `entry` | For apps without expo-router, if it isn't `index` or `App`. |
| `resolveNativeFiles` | `false` to load `.web.tsx` files instead of `.ios.tsx` / `.android.tsx`. |
| `proxy` | `false` to send requests straight from the browser. |
| `devicePlatform` | Packages that should see `ios` / `android` instead of `web`, such as your own packages in a monorepo. |
| `disablePlugins` | Panels to leave out, such as `['location']`. |
| `babelPlugins` | Babel plugins for your app's code. |
| `vite` | Merged into the Vite config. |
| `overrides`, `overridesDir`, `plugins` | See below. |

## Extending web-sim

**Overrides** change how a library runs in the simulator. Put one folder per package in `web-sim/overrides/` with an
`overrides.ts`:

```ts
import { defineOverrides } from 'web-sim'

export default defineOverrides('some-native-lib', [
  { versions: '>=2 <3', files: { 'lib/module/NativeThing.web.js': './NativeThing.ts' } },
])
```

**Plugins** add a panel and state your overrides read, and the CLI can drive. Add them with
`plugins: [definePlugin({...})]` in the config; the built-in ones in [`packages/web-sim/plugins`](packages/web-sim/plugins)
are good examples.

Both are described in [docs/architecture.md](docs/architecture.md).

## Developing web-sim

```sh
pnpm install
pnpm example      # examples/expo-default on http://localhost:5310
pnpm showcase     # examples/showcase on :5312
pnpm typecheck
```

Every push to `main` that changes `packages/web-sim` publishes to npm. See [docs/publishing.md](docs/publishing.md).
