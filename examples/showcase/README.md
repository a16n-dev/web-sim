# Wayfarer: a showcase app for web-sim

A small travel app that uses web-sim's simulated features together, on the kind of screens a real app has, so a
change to the simulator can be checked against realistic use rather than one API at a time (that's what
`examples/expo-modules` is for).

```sh
pnpm install
pnpm showcase        # http://localhost:5312
```

Sign in with any email and a password of 6 or more characters (a shorter one shows the error state).

## What each screen exercises

| Screen | Features |
| --- | --- |
| Sign in | Keyboard types (email, secure, `next` / `go` return keys), `KeyboardAwareScrollView` and `KeyboardToolbar` (react-native-keyboard-controller), `Alert.prompt` on iOS, toasts with haptics, the session kept in `expo-secure-store` |
| Splash and launch | `expo-splash-screen` held until the keychain is read; `Stack.Protected` routes; the Face ID / fingerprint lock (`expo-local-authentication`) when it's on |
| Trips | `NativeTabs` with a badge, Reanimated entering and layout animations, a spring on press, pull to refresh making a real request (fails offline, waits out the network panel's latency), long press for `ActionSheetIOS` / Android's alert, a destructive confirm |
| Trip | A parallax hero under a transparent header with a light status bar, `expo-linear-gradient`, `expo-image`, the photo picker, `expo-clipboard`, `expo-calendar`, a scheduled `expo-notifications` alert with a category, a file written with `expo-file-system` and shared with `expo-sharing` |
| Boarding pass | A full-screen modal that turns the brightness up (`expo-brightness`) and keeps the screen awake (`expo-keep-awake`), restoring both on close |
| Currency | A form sheet at half height with a grabber (`presentation: 'formSheet'`, `sheetAllowedDetents`) that rides up on the keyboard, and a decimal pad field with iOS's clear button (`clearButtonMode`) |
| Scan | A page sheet (`presentation: 'modal'`), dragged down to dismiss; `expo-camera`'s barcode scanner and torch, with the camera permission flow. `web-sim run camera scan '{"data":"M1TRAVELLER/ALEX K7Q2ZP LHRLISWF 0214","type":"pdf417"}'` scans a pass |
| Explore | A search field (`search` return key, clear button, dismissed on drag), `expo-location` position and reverse geocoding |
| Guide | `react-native-webview`: an HTML page with a base URL, `injectedJavaScriptBeforeContentLoaded` and `injectedJavaScript`, the bridge both ways (save a place, book a table and get a confirmation back), the drawn keyboard, a `<select>`, date and time inputs, `alert` / `confirm` and form validation inside the page, `onShouldStartLoadWithRequest` catching a link, and a live site with progress, back / forward and reload |
| Inbox | Notification permission, local and remote notifications as banners (push one from the notifications panel or `web-sim run notifications push '{"title":"Gate change","body":"WF 7 now departs from G96","data":{"tripId":"kyoto"}}'`), tapping a banner to open its trip, the badge, swipe to delete (gesture handler's `ReanimatedSwipeable`) |
| Profile | Live readings from the battery, network, device and locale plugins; appearance (`Appearance.setColorScheme`), rotation lock (`expo-screen-orientation`), haptics, the biometric lock, `expo-store-review` |
| Support | A chat with an inverted `FlatList`, a composer on `KeyboardAvoidingView`, and a Reanimated typing indicator |
| Everywhere | Light and dark, iOS and Android, portrait and landscape safe areas, a banner when offline (`expo-network`) or on low battery (`expo-battery`), Fraunces embedded by expo-font's config plugin (named `Fraunces-ExtraBold` on iOS and `Fraunces_800ExtraBold` on Android) |

## Scenarios to try

```sh
web-sim run network offline                  # the offline banner; pull to refresh fails
web-sim set battery level=0.12               # the low battery banner
web-sim set sim orientation=landscape        # safe areas around the Dynamic Island
web-sim set sim device=pixel-9               # the Android build of every screen
```

Fraunces is by the Fraunces Project Authors, under the SIL Open Font License.
