import { useSyncExternalStore } from 'react'
import { DEFAULT_DEVICE_ID, DEVICES } from '../devices/catalog.ts'
import type { Appearance, Device, DeviceHardware, Insets, Orientation, Platform } from '../devices/types.ts'
import type { EventInput, Level } from '../node/events/shared.ts'
import type { CameraFacing, CameraFeed, CapturedPhoto } from './media.ts'

export type { Appearance, Cutout, Device, DeviceHardware, Insets, Orientation, Platform } from '../devices/types.ts'
export type { Actor, EventInput, Level, SimEvent } from '../node/events/shared.ts'
export * from './clock.ts'
export * from './media.ts'
export * from './records.ts'
export * from './timezone.ts'

/**
 * The simulator's state, as the device would report it to the app.
 */
export type SimState = {
  device: Device
  orientation: Orientation
  /** The device's appearance setting, Light or Dark in Settings. System UI outside the app (Android's keyboard) follows it. */
  appearance: Appearance
  /**
   * The appearance the app's views get: the device's, unless the app pins one, as `UIUserInterfaceStyle` (Expo's
   * `userInterfaceStyle`) or `Appearance.setColorScheme` do. What the app draws, and what iOS draws in its windows (the
   * keyboard, alerts), follows this.
   */
  appAppearance: Appearance
}

/** An app's `userInterfaceStyle`: a pinned appearance, or `automatic` to follow the device. */
export type UserInterfaceStyle = Appearance | 'automatic'

/**
 * The colour of a system bar's content. `light` is light content, for dark backgrounds. `auto` follows the
 * appearance (light content in dark mode), as expo-status-bar's and react-native-screens' `auto` resolve it.
 * `default` is iOS's `UIStatusBarStyleDefault`: since iOS 17 the status bar picks light or dark from the content under
 * it, so the shell reads that content; Android, and the navigation bar, treat it as `auto`.
 */
export type StatusBarStyle = 'light' | 'dark' | 'auto' | 'default'

/**
 * What the app asks of the status bar. `screenStyle` is the focused navigator screen's `statusBarStyle`: while one is
 * set it wins over the `StatusBar` components' `style`, as a view controller's preference does on iOS.
 */
export type StatusBarUpdate = { style?: StatusBarStyle; hidden?: boolean; screenStyle?: StatusBarStyle | null }

export type DialogButton = { text: string; style?: 'default' | 'cancel' | 'destructive' }

/** What a permission is for. The shell words its prompt from this, as each OS words its own. */
export type PermissionKind =
  | 'camera'
  | 'microphone'
  | 'photos'
  | 'location'
  | 'location-background'
  | 'contacts'
  | 'calendar'
  | 'reminders'
  | 'notifications'
  | 'tracking'
  | 'motion'
  | 'face-id'

export type PermissionStatus = 'undetermined' | 'granted' | 'denied'

/**
 * A system dialog the shell draws over the app, in the platform's style.
 *
 * - `alert`: `Alert.alert`, with an optional text field (`Alert.prompt`).
 * - `action-sheet`: iOS's action sheet, or Android's bottom sheet.
 * - `permission`: the OS's permission prompt. Button 0 denies; 1 allows; for location, 2 allows once.
 * - `biometric`: Face ID, Touch ID or Android's biometric prompt for `sensor` (by default, what the device has). The
 *   shell adds controls for what the sensor sees. Button 0 is a match, 1 a failed match, 2 a cancel.
 * - `photo-picker`: the system photo picker over `photos` and `albums`. Button 1 picks `selected` (asset ids), 0 cancels.
 * - `camera`: the system camera app, seeing `feeds`. Button 1 uses the `photo` taken, 0 cancels.
 */
export type Dialog =
  | {
      kind: 'alert'
      title: string
      message?: string
      buttons: DialogButton[]
      input?: { secure?: boolean; defaultValue?: string; placeholder?: string }
    }
  | { kind: 'action-sheet'; title?: string; message?: string; buttons: DialogButton[] }
  | { kind: 'permission'; permission: PermissionKind; message?: string }
  | { kind: 'biometric'; reason?: string; cancelLabel?: string; sensor?: BiometricSensor }
  | { kind: 'store-review' }
  | { kind: 'share'; url: string; title?: string; mimeType?: string }
  | {
      kind: 'compose'
      channel: 'sms' | 'mail'
      recipients: string[]
      ccRecipients?: string[]
      bccRecipients?: string[]
      subject?: string
      body?: string
      attachments?: string[]
    }
  | {
      kind: 'photo-picker'
      multiple: boolean
      limit: number
      ordered?: boolean
      mediaTypes: ('images' | 'videos' | 'livePhotos')[]
      photos: PickerPhoto[]
      albums: { id: string; title: string; assetIds: string[] }[]
    }
  | { kind: 'camera'; facing: CameraFacing; feeds: Record<CameraFacing, CameraFeed> }

export type BiometricSensor = 'face' | 'touch' | 'fingerprint'

/** A photo the picker shows: its asset id, and a small image for the grid. */
export type PickerPhoto = { id: string; filename: string; thumbnail: string; favorite: boolean }

export type DialogResult = { button: number; text?: string; selected?: string[]; photo?: CapturedPhoto }

export type HapticKind =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'soft'
  | 'rigid'
  | 'selection'
  | 'success'
  | 'warning'
  | 'error'

/** Which of the app's haptic calls made a haptic: expo-haptics' impact, notification, selection or Android call. */
export type HapticCall = { method: 'impact' | 'notification' | 'selection' } | { method: 'android'; type: string }

export type SimNotification = { id: string; title?: string; subtitle?: string; body?: string; data?: unknown }

/** What the app's config (`app.json`) says, as far as the simulator draws it. */
export type FirebaseOptions = {
  apiKey?: string
  appId?: string
  projectId?: string
  messagingSenderId?: string
  storageBucket?: string
  databaseURL?: string
  clientId?: string
}

export type AppInfo = {
  name: string
  slug: string
  version: string
  bundleId: string
  /** The app icon's URL. */
  icon?: string
  splash: { backgroundColor: string; darkBackgroundColor?: string; image?: string; imageWidth: number } | null
  /** iOS usage descriptions, by Info.plist key (`NSCameraUsageDescription`). */
  usageDescriptions: Record<string, string>
  /** The app's resolved Expo config (`app.config.ts` or `app.json`), as `expo-constants` gives it in `expoConfig`. */
  config?: Record<string, any>
  /**
   * The Firebase options a native build reads from the app's `GoogleService-Info.plist` (iOS) and
   * `google-services.json` (Android), when the Expo config names them.
   */
  googleServices?: { ios?: FirebaseOptions; android?: FirebaseOptions }
  /** The packages the app depends on, from its `package.json`. */
  dependencies?: string[]
  /** The appearance the app pins by platform, from its Expo config's `userInterfaceStyle`. */
  userInterfaceStyle?: { ios: UserInterfaceStyle; android: UserInterfaceStyle }
  /** The fonts a native build embeds, by platform, under the names each platform gives them (`src/node/fonts.ts`). */
  fonts?: BundledFonts
}

/** One `@font-face`: a font file under a family name, for a weight (or a range, `1 1000`) and a style. */
export type BundledFont = { family: string; url: string; weight: string; style: 'normal' | 'italic' }
export type BundledFonts = { ios: BundledFont[]; android: BundledFont[] }

/**
 * The shell's side of the simulator. It lives on the shell's window; the app reaches it through `window.parent`,
 * which works because both share an origin. Overrides talk to it through this module and keep no state of their
 * own, because a module an override imports can be loaded twice: once in the pre-bundle, once as source.
 */
export interface SimHost {
  getState(): SimState
  subscribe(listener: () => void): () => void
  /** What the app's status bar components ask for. The last call wins. */
  setStatusBar(update: StatusBarUpdate): void
  app: AppInfo
  showDialog(dialog: Dialog): Promise<DialogResult>
  haptic(kind: HapticKind, call?: HapticCall): void
  getPermission(kind: PermissionKind): PermissionStatus
  setPermission(kind: PermissionKind, status: PermissionStatus): void
  /** Shows a notification banner. Resolves true when it is tapped, false when it goes away. */
  notify(notification: SimNotification): Promise<boolean>
  /** The splash screen: kept up until `hideSplash` once `preventAutoHideSplash` is called, else hidden on first render. */
  preventAutoHideSplash(): void
  hideSplash(options?: { fade?: boolean; duration?: number }): void
  /** The app rendered for the first time. */
  appRendered(): void
  /** Rotates to and holds an orientation, as `expo-screen-orientation`'s locks do; null lets the user rotate. */
  setOrientationLock(lock: Orientation | null): void
  getOrientationLock(): Orientation | null
  /** Android's navigation bar: the colour of its handle or buttons, and whether it shows. */
  setNavigationBar(update: { style?: StatusBarStyle; hidden?: boolean }): void
  /** Plugins' state and events, which their panels and their overrides share. */
  plugins: PluginHost
  getNavigationBar(): { style: StatusBarStyle; hidden: boolean }
  /** Adds an event to the simulator's log. `maxString` (default 1 KB) is the longest string kept in `data`. */
  log(input: EventInput & { maxString?: number }): void
  /**
   * Stops the app (its frame is removed, so its pages unload and its databases close), runs `work` while no app is
   * running, then launches it fresh. The shell's own; absent from the fallback host.
   */
  relaunch?(work?: () => Promise<void>): Promise<void>
  /** Every permission back to not asked, as the toolbar's button does. The shell's own. */
  resetPermissions?(): void
  /** `Appearance.setColorScheme`: pins the app's appearance until the next launch; null follows the config again. */
  setAppColorScheme?(scheme: Appearance | null): void
}

/**
 * The shell's plugin state, by plugin id. Values are plain JSON, so they read the same from the app's window.
 */
export interface PluginHost {
  /** The plugin's state, or undefined when no plugin with that id is loaded. */
  get(id: string): Record<string, unknown> | undefined
  set(id: string, patch: Record<string, unknown>): void
  subscribe(id: string, listener: () => void): () => void
  /** Sends an event on the plugin's channel. `from` says which side sent it, so each side hears only the other. */
  emit(id: string, event: string, payload: unknown, from: 'app' | 'shell'): void
  on(id: string, event: string, listener: (payload: unknown) => void, side: 'app' | 'shell'): () => void
  /** How many listeners one side has for an event. */
  listenerCount(id: string, event: string, side: 'app' | 'shell'): number
}

declare global {
  interface Window {
    __webSimHost?: SimHost
    __webSimBackListeners?: Set<() => boolean>
    /** On the window of a phone popped out of the shell's tab: the shell's own window. */
    __webSimShell?: Window
  }
}

let fallback: SimHost | null = null

/**
 * A host for the app opened on its own, outside the shell: the default device, never changing.
 */
function fallbackHost(): SimHost {
  const state: SimState = {
    device: DEVICES.find((device) => device.id === DEFAULT_DEVICE_ID)!,
    orientation: 'portrait',
    appearance: 'light',
    appAppearance: 'light',
  }
  const permissions = new Map<PermissionKind, PermissionStatus>()
  return {
    getState: () => state,
    subscribe: () => () => undefined,
    setStatusBar: () => undefined,
    app: { name: document.title, slug: 'app', version: '1.0.0', bundleId: 'com.example.app', splash: null, usageDescriptions: {} },
    showDialog: (dialog) => {
      if (dialog.kind === 'alert') {
        window.alert([dialog.title, dialog.message].filter(Boolean).join('\n\n'))
      }
      return Promise.resolve({ button: dialog.kind === 'permission' ? 1 : 0 })
    },
    haptic: () => undefined,
    getPermission: (kind) => permissions.get(kind) ?? 'undetermined',
    setPermission: (kind, status) => permissions.set(kind, status),
    notify: () => Promise.resolve(false),
    preventAutoHideSplash: () => undefined,
    hideSplash: () => undefined,
    appRendered: () => undefined,
    setOrientationLock: () => undefined,
    getOrientationLock: () => null,
    setNavigationBar: () => undefined,
    plugins: {
      get: () => undefined,
      set: () => undefined,
      subscribe: () => () => undefined,
      emit: () => undefined,
      on: () => () => undefined,
      listenerCount: () => 0,
    },
    getNavigationBar: () => ({ style: 'auto', hidden: false }),
    log: () => undefined,
  }
}

/**
 * The shell's window, which outlives the app's, so state kept on it lasts across reloads. Usually the app's parent;
 * while the phone is popped out into its own window, that window points back to the shell's.
 */
export function shellWindow(): Window {
  try {
    const parent = window.parent
    if (parent !== window && parent.__webSimHost !== undefined) {
      return parent.__webSimShell ?? parent
    }
  } catch {
    // A parent on another origin.
  }
  return window
}

export function getHost(): SimHost {
  if (window.__webSimHost !== undefined) {
    return window.__webSimHost
  }
  try {
    if (window.parent !== window && window.parent.__webSimHost !== undefined) {
      return window.parent.__webSimHost
    }
  } catch {
    // A parent on another origin.
  }
  fallback ??= fallbackHost()
  return fallback
}

export function getState(): SimState {
  return getHost().getState()
}

export function subscribe(listener: () => void): () => void {
  return getHost().subscribe(listener)
}

export function useSimState(): SimState {
  return useSyncExternalStore(subscribe, getState)
}

export function platform(): Platform {
  return getState().device.platform
}

/**
 * The user agent the platform's WebView sends on the simulated device: WKWebView's on iOS (no `Version/` or
 * `Safari/`, unlike Safari's), the Android System WebView's with `; wv` on Android. `getWebViewUserAgentAsync` and
 * react-native-webview's pages both use it.
 */
export function webViewUserAgent(device: Device = getState().device): string {
  const info = hardware(device)
  return device.platform === 'ios'
    ? `Mozilla/5.0 (iPhone; CPU iPhone OS ${device.osVersion.replace(/\./g, '_')} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`
    : `Mozilla/5.0 (Linux; Android ${info.osRelease ?? device.osVersion}; ${info.modelName} Build/${info.osBuildId}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36`
}

/** The screen's size in the current orientation. */
export function screenSize(state: SimState = getState()): { width: number; height: number } {
  const { width, height } = state.device.screen
  return state.orientation === 'portrait' ? { width, height } : { width: height, height: width }
}

export function insets(state: SimState = getState()): Insets {
  return state.device.insets[state.orientation]
}

/**
 * A value every copy of an override shares for the shell's session, such as the battery's level: kept on the host,
 * made by `create` on first use, gone when the shell reloads.
 */
export function sessionValue<T>(key: string, create: () => T): T {
  const host = getHost() as SimHost & { __webSimSession?: Map<string, unknown> }
  host.__webSimSession ??= new Map()
  if (!host.__webSimSession.has(key)) {
    host.__webSimSession.set(key, create())
  }
  return host.__webSimSession.get(key) as T
}

/**
 * What the device reports about its hardware, with generic values for a device the catalogue does not describe.
 */
export function hardware(device: Device = getState().device): DeviceHardware & { modelName: string } {
  const ios = device.platform === 'ios'
  return {
    brand: ios ? 'Apple' : 'generic',
    manufacturer: ios ? 'Apple' : 'unknown',
    osBuildId: ios ? '23A341' : 'AP4A.250205.002',
    yearClass: 2024,
    totalMemory: 8 * 1024 ** 3,
    totalStorage: 128 * 1024 ** 3,
    cpuArchitectures: [ios ? 'arm64e' : 'arm64-v8a'],
    ...device.hardware,
    modelName: device.hardware?.modelName ?? device.label,
  }
}

export function setStatusBar(update: StatusBarUpdate): void {
  getHost().setStatusBar(update)
}

/**
 * Android's back button. Listeners run newest first until one returns true, as `BackHandler` runs them.
 */
export function addBackListener(listener: () => boolean): () => void {
  const listeners = (window.__webSimBackListeners ??= new Set())
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Presses back in the app's window: the listeners first, then the browser history, which expo-router and React
 * Navigation keep in step with the screens on the web. Returns whether anything handled it.
 */
export function pressBack(appWindow: Window = window): boolean {
  const listeners = [...(appWindow.__webSimBackListeners ?? [])].reverse()
  if (listeners.some((listener) => listener())) {
    return true
  }
  if (appWindow.history.length > 1) {
    appWindow.history.back()
    return true
  }
  return false
}

export function app(): AppInfo {
  return getHost().app
}

export function showDialog(dialog: Dialog): Promise<DialogResult> {
  return getHost().showDialog(dialog)
}

export function haptic(kind: HapticKind, call?: HapticCall): void {
  getHost().haptic(kind, call)
}

export function notify(notification: SimNotification): Promise<boolean> {
  return getHost().notify(notification)
}

/**
 * The shape Expo's permission APIs answer with. On iOS a denied permission cannot be asked for again; on Android it
 * can, until the user picks "Don't allow" twice, which is simplified here to the same rule.
 */
export type PermissionResponse = {
  status: PermissionStatus
  granted: boolean
  canAskAgain: boolean
  expires: 'never'
}

export function permissionResponse(status: PermissionStatus): PermissionResponse {
  return { status, granted: status === 'granted', canAskAgain: status === 'undetermined', expires: 'never' }
}

export function getPermission(kind: PermissionKind): PermissionResponse {
  return permissionResponse(getHost().getPermission(kind))
}

/**
 * Asks for a permission as the OS does: the prompt shows only while it is undetermined, and the answer is kept
 * until the simulator's permissions are reset. `message` is the iOS usage description, when the module has one.
 */
export async function requestPermission(kind: PermissionKind, message?: string): Promise<PermissionResponse> {
  const host = getHost()
  const current = host.getPermission(kind)
  if (current !== 'undetermined') {
    return permissionResponse(current)
  }
  const { button } = await host.showDialog({ kind: 'permission', permission: kind, message })
  const status: PermissionStatus = button === 0 ? 'denied' : 'granted'
  host.setPermission(kind, status)
  return permissionResponse(status)
}

/**
 * An override's handle on its plugin: the state the plugin's panel shows and changes, and the events between them.
 * The state is the plugin's `initialState` until the panel changes it; outside the shell, `fallback`.
 *
 * ```ts
 * const battery = plugin('battery', { level: 1, charging: false })
 * battery.get().level
 * battery.subscribe(() => emitLevel(battery.get().level))
 * ```
 */
export function plugin<S extends Record<string, unknown>>(id: string, fallback: S) {
  const host = () => getHost().plugins
  const get = (): S => (host().get(id) as S | undefined) ?? fallback
  const subscribe = (listener: () => void) => host().subscribe(id, listener)
  return {
    get,
    set: (patch: Partial<S>) => host().set(id, patch),
    subscribe,
    /** Calls `listener` with each new state, and returns its removal. */
    watch(listener: (state: S, previous: S) => void): () => void {
      let previous = get()
      return subscribe(() => {
        const next = get()
        if (next !== previous) {
          const last = previous
          previous = next
          listener(next, last)
        }
      })
    },
    use: (): S => useSyncExternalStore(subscribe, get),
    /** Sends an event to the plugin's shell side. */
    emit: (event: string, payload?: unknown) => host().emit(id, event, payload, 'app'),
    /** Listens to events the plugin's panel or the CLI sends. */
    on: (event: string, listener: (payload: unknown) => void) => host().on(id, event, listener, 'app'),
    /** Adds an event to the simulator's log under the plugin's id: `log('request', ...)` logs `network.request`. */
    log: (kind: string, summary: string, data?: unknown, options?: LogOptions) => log(kind.startsWith(`${id}.`) ? kind : `${id}.${kind}`, summary, data, options),
  }
}

export type LogOptions = { level?: Level; span?: string; cause?: string; maxString?: number }

/**
 * Adds an event to the simulator's log, which `web-sim logs` and the shell show. `kind` is dotted and source-first
 * (`notifications.scheduled`); `summary` is one readable line; `data` is any value, copied as JSON with long strings
 * cut. Events logged here are the app's (`actor: app`).
 *
 * ```ts
 * log('notifications.scheduled', 'Reminder in 30 s', { identifier, trigger }, { span: identifier })
 * ```
 */
export function log(kind: string, summary: string, data?: unknown, options?: LogOptions): void {
  getHost().log?.({ kind, summary, data, actor: 'app', ...options })
}

/** A line in a log a plugin keeps in its state: what the app asked for, or wrote. */
export type LogEntry = { time: number; text: string }

/** Adds an entry to a log, keeping the newest `max`. A repeat of the last entry replaces it, with the new time. */
export function appendLog(entries: LogEntry[], text: string, max = 20): LogEntry[] {
  const last = entries.at(-1)
  const base = last !== undefined && last.text === text ? entries.slice(0, -1) : entries
  return [...base, { time: Date.now(), text }].slice(-max)
}
