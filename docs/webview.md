# react-native-webview: design proposal

Status: approved 2026-12-03 with the recommended answers to the open questions (stream, Blink on iOS, per-platform cookies). Phases 1 (the core stream) and 2 (typing and system UI) are built; phases 3 and 4 are to come. See Plan.

## Summary

`react-native-webview` has no web build, so today an app that uses it shows nothing (or fails to load) in web-sim.
This proposal draws a `WebView` by running its page in a **headless Chrome on the dev server** and streaming the
page into the WebView's box in the app, with the app's touches, scrolls and keystrokes sent back. A page loaded this
way is at its real origin, with nothing in the way of framing, so everything the native component offers can be
built on the Chrome DevTools Protocol (CDP): `injectedJavaScript`, the `ReactNativeWebView.postMessage` bridge,
`onShouldStartLoadWithRequest`, navigation events, the phone's user agent, and its cookies.

A page that is already same-origin with the app (an `html` source, or a URL on the dev server) skips the stream and
renders in an iframe, where all of that can be done in the app's own window, with no latency.

A spike on this machine (Chrome 158 headless via `playwright-core`, a 390×700 mobile viewport at 3×, JPEG at
quality 70) gave: Chrome launched in 430 ms; 60 frames a second while the page animates, none while it is still;
about 30 KB a frame; 24 ms from a dispatched touch to the frame that shows it; and a touch drag through CDP scrolls
the page with Chrome's own fling (it kept moving 50 px after the finger lifted). That is good enough to be the
default, not a fallback.

## Why not an iframe

An iframe of the page's URL is the obvious approach and the first one anyone tries. It fails in two ways:

- **Many pages refuse to be framed.** `X-Frame-Options: DENY` / `SAMEORIGIN` or CSP `frame-ancestors` blank the
  frame: login pages, payment pages, most large sites. These are exactly the pages apps put in WebViews.
- **A cross-origin frame is closed to the app.** The app can't inject script into it, so there is no
  `injectedJavaScript` and no `window.ReactNativeWebView`, so no bridge. It can't see or veto navigations
  (`onShouldStartLoadWithRequest`, `onNavigationStateChange` with the URL), can't set the user agent, and the
  frame's cookies are the browser's, third-party and partitioned, not the phone's.

A **rewriting proxy** (serve the page through the dev server, on a `*.localhost` subdomain, with the framing headers
stripped and a script injected) fixes framing and injection, and keeps native scrolling and typing. It was
considered and set aside: the page no longer runs at its own origin, so its own `fetch`es to its API are
cross-origin and need CORS it doesn't send, `location.origin` is wrong, OAuth redirects and `postMessage` origin
checks fail, service workers don't register, and absolute links escape the proxy. It works for simple pages and
breaks on the ones that matter, in ways that are hard to explain to a user.

## Architecture

```
app iframe (shell tab)                     dev server (Node)                      headless Chrome
┌──────────────────────┐   WebSocket    ┌──────────────────────────┐    CDP    ┌──────────────────┐
│ <WebView> override   │ ─────────────▶ │ WebViewHost              │ ────────▶ │ one page per     │
│  canvas in the box   │  input, props, │  browser (lazy, shared)  │           │ WebView, in one  │
│  pointer/key → msgs  │  ref calls     │  context (the WebView's  │ ◀──────── │ persistent       │
│  frames → canvas     │ ◀───────────── │  cookie store)           │  frames,  │ context          │
│  events → props      │  JPEG frames,  │  page per WebView        │  events,  │                  │
└──────────────────────┘  events        └──────────────────────────┘  bindings └──────────────────┘
```

- **The override** (`overrides/react-native-webview/`) replaces the package's entry with a `WebView` component that
  renders a `<canvas>` sized to its layout, opens a socket to the dev server, and translates props, events and ref
  methods to messages. It keeps no state beyond the socket and the canvas (overrides can load twice).
- **`WebViewHost`** (`src/node/webview/`) is a Vite plugin beside the proxy. It launches Chrome on the first
  WebView and closes it a minute after the last one goes, so apps without WebViews pay nothing. Each WebView gets a
  page; the page is closed when the WebView unmounts or its socket drops (app reload, tab closed).
- **Its own socket**, `/__web-sim/webview?id=`, not Vite's HMR channel: frames are binary and frequent, and must not
  queue behind module updates or control replies.
- **Chrome comes from `playwright-core`**, already a dependency, launched with `channel: 'chrome'` (the installed
  Chrome, which web-sim's users have, since the shell runs in it), falling back to Playwright's Chromium if that is
  installed. `web-sim doctor` reports which one, or how to get one. No download at install.

### Frames

- `Page.startScreencast` with JPEG, at the WebView's size times the device's pixel ratio, capped at what the shell
  actually shows (the drawn phone is often scaled down, so a 3× phone rarely needs 3× frames).
- Once the page has been still for 150 ms, a lossless PNG of the whole page at the phone's resolution
  (`Page.captureScreenshot`) replaces the last JPEG, so text at rest is as sharp as the app's own; the JPEGs (quality
  85) are only for motion. The client resamples it to the canvas with high-quality smoothing. The canvas follows the
  frame's `devicePixelRatio`, which the shell's zoom on the device reaches, so it is resized when the zoom changes.
- Chrome sends the next frame only after the last is acked. The server acks when the client has **drawn** the frame
  (`createImageBitmap` then `drawImage`), so a slow tab drops frames instead of building a queue: latency stays
  bounded and the newest frame always wins.
- A still page sends nothing. A WebView that is off-screen or behind another screen (a tab not focused, a closed
  modal kept mounted) stops its screencast, from an `IntersectionObserver` on the canvas.
- Until the first frame, the box shows the WebView's background (`backgroundColor`, white by default), and
  `renderLoading` when `startInLoadingState`, as native does.
- WebRTC was considered for the transport. It would cut bandwidth on video-heavy pages, but headless Chrome has no
  simple way to produce a WebRTC track of a page, and on loopback the screencast is already at 60 fps.

### Viewport and device

- `Emulation.setDeviceMetricsOverride` with the box's size, the device's pixel ratio and `mobile: true`;
  `setTouchEmulationEnabled`, so pages see a touch device (`pointer: coarse`, no hover). A `ResizeObserver` on the
  box resizes the page on layout changes and rotation.
- The user agent is the platform WebView's for the simulated device (WKWebView on iOS, Android System WebView with
  `; wv`), the same string `expo-constants`' `getWebViewUserAgentAsync` returns, so they move together. `userAgent`
  replaces it and `applicationNameForUserAgent` appends to it, as on the device.
- Appearance (`prefers-color-scheme`) follows the device's, through `Emulation.setEmulatedMedia`; locale and time
  zone follow the locale plugin, through `Emulation.setLocaleOverride` / `setTimezoneOverride`; geolocation, when
  the page asks and the app has location permission, comes from the location plugin through
  `Emulation.setGeolocationOverride`. The page's inputs come from plugins, never the computer, as for the app.
- **The engine is Blink on both platforms.** On iOS the real WebView is WebKit, so WebKit-only behaviour and bugs
  won't show. That is the main fidelity gap; it is accepted (see Open questions).

### Input

- **Touch.** Pointer events on the canvas become `Input.dispatchTouchEvent` at the same point. Chrome does the rest:
  taps, long press, scroll with fling, overscroll, `touch-action`, and the page's own gesture handlers. Two-finger
  pinch uses the shell's existing pinch gesture, if it has one, else option-drag as in Xcode's Simulator.
- **The computer's wheel or trackpad** becomes `Input.dispatchMouseEvent` `mouseWheel`, as it scrolls the app.
- **The on-screen keyboard.** A script in every page (see the bridge) reports focus on an editable element with what
  the keyboard plugin reads from an app field: `inputmode`, `enterkeyhint`, `type`, `autocapitalize`,
  `autocorrect`, and the text before the caret. The keyboard plugin shows the same keyboard as for an app field;
  its key presses go back as `Input.insertText` (text) and `Input.dispatchKeyEvent` (Backspace, Return, arrows).
  This needs the keyboard plugin's field handling split into a "field" interface with two kinds, a field in the
  app's document (today's code) and a field in a WebView. `KeyboardAvoidingView` and keyboard events work unchanged,
  since the keyboard is the same one. `keyboardDisplayRequiresUserAction` and `hideKeyboardAccessoryView` follow.
- **The computer's keyboard**: while a WebView field has focus, keys pressed in the shell are sent as key events,
  so typing works as in an app field. Copy and paste go through the clipboard plugin.

### Native UI a page can open

These are drawn by the OS on a phone, and by the headless Chrome not at all, so each is caught and drawn by the shell:

| Page does | Caught with | Shown as |
| --- | --- | --- |
| `alert`, `confirm`, `prompt` | `Page.javascriptDialogOpening`, answered with `handleJavaScriptDialog` | The shell's system alert, as native WebView shows one |
| `<input type=file>` | `Page.setInterceptFileChooserDialog` | The photos plugin's picker (images and video), as iOS offers the photo library |
| `<select>`, date and time inputs | The page script, on focus | The platform's picker (iOS wheel sheet, Android dialog), its choice set in the page |
| `window.open`, `target=_blank` | `Target.targetCreated` with an opener | `onOpenWindow` when the app handles it, else navigates this WebView (`setSupportMultipleWindows` off) |
| A download | `Browser.setDownloadBehavior` events | `onFileDownload` (iOS), else nothing, as on the device |
| Geolocation, camera, microphone prompts | `Browser.grantPermissions`, from the app's permissions | The app's permission decides; Android `onPermissionRequest` |
| Audio | Not available headless | Silent: documented gap |

## The bridge and the props

Everything script-side goes through one small script, registered with `Page.addScriptToEvaluateOnNewDocument` so it
runs before the page's own, in every frame:

- defines `window.ReactNativeWebView.postMessage(string)` (rejecting non-strings, as native does), which calls a
  `Runtime.addBinding` binding; the server sends it to the app as `onMessage` with `{ data, url, title, loading,
  canGoBack, canGoForward }`;
- reports focus, scroll and the select/date inputs above;
- runs `injectedJavaScriptBeforeContentLoaded` straight away, and `injectedJavaScript` on `DOMContentLoaded`, in
  the main frame or every frame (`...ForMainFrameOnly` false), as WKWebView's user scripts do.

| Prop / method | Built on |
| --- | --- |
| `source.uri`, `headers` | `Page.navigate`; the headers go on the first request only (`Fetch.continueRequest`), as on the device |
| `source.method: 'POST'`, `body` | The first request rewritten through `Fetch` |
| `source.html`, `baseUrl` | Navigate to `baseUrl` (or `about:blank`) and fulfil that document request with the HTML, so the page has `baseUrl`'s origin |
| `onLoadStart`, `onLoad`, `onLoadEnd`, `onLoadProgress` | `Page.frameStartedLoading`, `loadEventFired`, `frameStoppedLoading`; progress from the main frame's request count |
| `onNavigationStateChange` | `Page.frameNavigated` / `navigatedWithinDocument` with `Page.getNavigationHistory` for `canGoBack` / `canGoForward` |
| `onError`, `onHttpError` | `Network.loadingFailed` / `responseReceived` (status ≥ 400) for the main document |
| `onShouldStartLoadWithRequest` | `Fetch.enable` for document requests: each is paused, asked of the app over the socket, then continued or failed. Same-document navigations (`pushState`, hashes) are reported, not blocked, as on iOS |
| `originWhitelist` | Checked before asking the app; a URL outside it goes to `Linking.openURL` (the shell's open-URL handling) |
| `injectJavaScript`, `postMessage`, `requestFocus` | `Runtime.evaluate`; `postMessage` dispatches a `message` event on the page |
| `goBack`, `goForward`, `reload`, `stopLoading`, `clearHistory`, `clearCache` | `Page.navigateToHistoryEntry`, `reload`, `stopLoading`, `resetNavigationHistory`, `Network.clearBrowserCache` |
| `onContentProcessDidTerminate`, `onRenderProcessGone` | `Inspector.targetCrashed` |
| `onScroll`, `scrollEnabled`, `bounces`, `pullToRefreshEnabled`, `showsVerticalScrollIndicator` | The page script (scroll events, `overflow`, `overscroll-behavior`), and the iOS bounce / refresh drawn as `touch.ts` draws them for app lists |
| `allowsBackForwardNavigationGestures` | An edge drag on the canvas calls `goBack` / `goForward` |
| `javaScriptEnabled`, `mediaPlaybackRequiresUserAction`, `allowsInlineMediaPlayback` | `Emulation.setScriptExecutionDisabled`, Chrome's autoplay policy |
| `incognito` | A fresh, throwaway browser context for that WebView |
| `webviewDebuggingEnabled` | Not needed: every page can be inspected at `chrome://inspect`, and the panel links to it |

Props that only change native rendering (`decelerationRate`, `dataDetectorTypes`, `textZoom`, `contentMode`) are
accepted, and either approximated through CSS or ignored, each noted in the override's `note`.

## Cookies

The WebView's cookie store is the persistent browser context, kept with the app's other state in
`node_modules/.cache/web-sim/webview/`, so like the phone's it survives the app and the dev server, and the storage
plugin's reset clears it with `cookies`.

How it meets the app's own cookie jar (`src/node/proxy.ts`) follows each platform:

- **Android**: React Native's networking and the WebView share `CookieManager`, so the two are one jar. The
  context's cookies are synced both ways with the proxy's jar (`Network.setCookies` / `getAllCookies`, on each
  change).
- **iOS**: `WKHTTPCookieStore` is separate from `NSHTTPCookieStorage`. They stay separate unless the WebView sets
  `sharedCookiesEnabled`, which copies the app's cookies into the WebView when it loads, as on the device.
  `@react-native-cookies/cookies`' `useWebKit` reads and writes the context directly.

The cookie button in the toolbar lists both stores on iOS, labelled.

## The panel, the CLI and the log

A `webview` plugin (active when `react-native-webview` is installed) shows the open WebViews: URL, title, loading,
back/forward, the last messages each way, and a link to inspect each page in Chrome's DevTools. Everything in it is
scriptable, as CLAUDE.md asks:

```sh
web-sim run webview list
web-sim run webview navigate '{"url":"https://example.com"}'      # the focused (or only) WebView, or "id"
web-sim run webview eval '{"js":"document.title"}'
web-sim run webview message '{"data":"{\"type\":\"ping\"}"}'        # as if the page posted it
web-sim run webview back
```

The event log gets `webview.navigation`, `webview.blocked` (an `onShouldStartLoadWithRequest` that said no),
`webview.message` (both ways, `actor` app or page), `webview.error`, and the page's console as `webview.console`, at
debug level, so a failing page explains itself in the log drawer.

## The same-origin fast path

When a WebView's source is `html` with no `baseUrl` or one on the dev server, or a `uri` on the dev server's origin,
there is nothing to stream: an iframe (`srcdoc`, or the URL) is same-origin with the app, so the override does all
of the above in the app's window, with no Chrome. The bridge script is injected into the frame directly;
navigations are seen from the frame's `load` and `navigate` events; touch scrolling and the keyboard already work in
a same-origin document (`touch.ts` and the keyboard's `fields.ts` take any document).

It is the same component with a second backend behind one interface (`load`, `injectJavaScript`, `goBack`, ... and
the events), so props behave the same either way, and a test runs against both. A navigation from a fast-path page
to another origin hands over to the stream.

## Costs and risks

- **CPU and memory.** A Chrome renderer per WebView (roughly 50–150 MB) and JPEG encoding while a page animates. One
  WebView, the common case, is cheap; a feed of embedded WebViews would not be. Pages are closed with their WebView,
  and off-screen ones stop streaming.
- **Fidelity.** Blink, not WebKit, on iOS; no audio; text selection handles and the page's context menu are
  Chrome's or absent. Pinch zoom is approximate.
- **Latency.** About 25 ms on loopback, plus the app's frame. Fine for taps, typing and scrolling; noticeable only
  in drag-to-draw pages. A remote dev server (web-sim over a network) adds the round trip.
- **Chrome is required** for WebViews to work. Without one, the WebView shows a message saying so, and `web-sim
  doctor` says how to fix it.
- **The keyboard refactor** touches a plugin many tests lean on; it is done first and on its own, with no behaviour
  change for app fields.

## Plan

1. **Core stream** (built). The override, `WebViewHost`, frames, touch, wheel and the computer's keys, `uri` / `html`
   sources, navigation and load events, the bridge and injected JavaScript, ref methods,
   `onShouldStartLoadWithRequest`, the page's dialogs as system alerts, and new windows. Tested on
   `examples/expo-modules`' `/webview` screen (a page that exercises the bridge, and github.com, which refuses
   framing) on an iPhone and a Pixel.
2. **Typing and system UI** (built): the drawn keyboard for the page's fields, the file chooser, selects, and date,
   time and colour inputs. Tested on the same screen, which gained a select, a file input, a date input and a
   textarea low enough for the keyboard to cover, on an iPhone and a Pixel.
3. **Cookies, panel, CLI and log**, and the page's inputs from plugins: locale and time zone, location, the network
   plugin's offline state.
4. **Same-origin fast path**.

### What phase 1 does differently from the design above

- **The library's own JavaScript runs.** The override replaces only the native view (`RNCWebViewNativeComponent`)
  and module (`RNCWebViewModule`), and picks `WebView.ios.js` or `WebView.android.js`, with the package's `lib/`
  seeing the device's platform. So prop defaults, `originWhitelist`, `renderLoading` / `renderError`, and the
  lock-based `onShouldStartLoadWithRequest` are the library's, and the native events carry each platform's fields
  (iOS's `navigationType` and `mainDocumentURL`; Android not asking about the loads the app starts). The override
  targets 14.0.1, Expo SDK 58's version, not 13.x.
- **Site isolation stays on.** Turning it off means replacing Playwright's `--disable-features` list, which it needs
  for Fetch interception. Frames from other sites are still drawn, but don't get the bridge or the injected
  JavaScript (`...ForMainFrameOnly: false`); attaching to them is for later.
- **Injected JavaScript runs inside the bootstrap script's function**, not at the top level, so a `var` in it isn't a
  global. It is spliced in as source, so a page's CSP doesn't stop it, and the after-load script is the first
  `DOMContentLoaded` (iOS) or `load` (Android) listener. `injectJavaScript` from the app does run at the top level.
- **The title comes from the page** (the bootstrap reports `document.title`), and the history from the last
  navigation: a page whose navigation is held for the app's decision doesn't answer CDP.
- **Same-document navigations** (`pushState`, fragments) update the URL and history but fire no events.
- **Back to an HTML source's page** loads the HTML again, as the platform's history keeps it.
- **Typing** is the computer's keyboard and paste, while the WebView has the focus; the drawn keyboard is phase 2.

### What phase 2 does differently from the design above

- **No keyboard refactor.** The keyboard plugin's protocol (`focus`, `text`, `blur` and `physical-key` from the app;
  `edit`, `dismiss` and `sync` from the shell) already lets any app-side code be the focused field, so the WebView's
  view speaks it while its canvas has the focus and a field in the page does. The app's own field code sees no
  focused field then, and leaves those messages alone. A drawn key's edit becomes `Input.insertText`, or Backspace
  and Return key events, so the page sees real typing.
- **The page scrolls its field clear of the keyboard**, as WKWebView does: the view sends how much of its box the
  keyboard covers, and the page scrolls the focused element above it. The page's viewport isn't resized.
- **A `<select>` is an action sheet** of its enabled options (the current one marked), on both platforms, standing in
  for iOS's wheel and Android's list dialog. Multiple selects keep Chrome's own handling, which draws nothing.
- **Date, time, month, week and colour inputs ask for the value as text** in an alert, in the format the input takes
  (`YYYY-MM-DD` and so on), since web-sim draws no date or colour picker yet. A drawn picker is a gap to fill.
- **File inputs offer photos only.** iOS shows Photo Library or Take Photo (Files is left out: web-sim has none);
  Android opens its photo picker; a `capture` input goes straight to the camera, asking for the camera permission
  first. The page gets JPEGs (`image.jpg` on iOS, as Safari renames them). An input that accepts no images says
  there is nothing to choose. The photos and camera plugins now turn on for apps with react-native-webview.
- **Selects and pickers are caught in the top frame only**, like the bridge; a cross-site frame's select draws nothing.

### The page presents as the phone's WebView

- The user agent is the platform WebView's; on Android the client hints (`Sec-CH-UA*`, `navigator.userAgentData`) name
  Android System WebView at the user agent's version, with the model and Android version. iOS sends none, as WebKit
  doesn't, and its page has none of Chromium's own objects (`window.chrome`, `userAgentData`, `connection`,
  `deviceMemory`) and Apple as `navigator.vendor`.
- `screen` is the phone's screen, not the WebView's box; `navigator.languages`, `Accept-Language`, `Intl` and the time
  zone are the locale plugin's, not the computer's, and change with it.
- The page doesn't see automation: no `navigator.webdriver`, as on a phone. Its hardware is the phone's: CPU cores,
  memory (Android's `deviceMemory`, from the device's hardware) and WebGL's GPU (Apple's on an iPhone, a Pixel's Mali,
  else an Adreno), not the computer's.
- What can't match: the engine is Blink on iOS too, so a page or bot wall that probes for WebKit's behaviour finds
  Chrome under an iPhone user agent, and Chrome runs headless. Sites behind a bot wall (Imperva, DataDome, some
  Cloudflare settings) may still challenge the WebView; coles.com.au sometimes does, and more so after many loads
  from one address in a short time. A site that matters can be checked on a device or Xcode's Simulator.

## Open questions

1. **Streamed Chrome as the default for other origins**, with the iframe only for same-origin pages (this
   proposal), or the rewriting proxy, which feels more native but breaks pages that check their origin or call
   their own API?
2. **Blink on iOS.** Accept it, or later offer Playwright's WebKit build for iOS WebViews? It is closer to Safari
   but is a separate download of several hundred MB, and its screencast is Playwright's, not CDP.
3. **Cookies**: model each platform as above, or always share one jar, which is simpler but hides the iOS
   `sharedCookiesEnabled` bug class from the people who need to see it?
