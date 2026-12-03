import { useEffect } from 'react'
import { AccessibilityInfo as WebAccessibilityInfo, View } from 'react-native-web'
import * as ReactNativeWeb from 'react-native-web'
import {
  addBackListener,
  getPermission,
  requestPermission,
  setStatusBar,
  showDialog,
  type DialogButton,
  type PermissionKind,
  type StatusBarStyle,
} from '../../runtime/index.ts'

export * from 'react-native-web'
/** Against the keyboard the `keyboard` plugin draws. */
import { Keyboard, KeyboardAvoidingView } from './keyboard.tsx'

export { Keyboard, KeyboardAvoidingView }

/**
 * react-native-web reports a screen reader as on, which makes libraries take their accessibility paths (some toast
 * libraries render nothing). A simulated phone has VoiceOver and TalkBack off.
 */
export const AccessibilityInfo = {
  ...WebAccessibilityInfo,
  isScreenReaderEnabled: () => Promise.resolve(false),
  fetch: () => Promise.resolve(false),
}

/**
 * React Native internals that native-only libraries import at module load. react-native-web does not export them,
 * so these inert versions let those libraries load. Native components render as plain views.
 */
export const TurboModuleRegistry = {
  get: () => null,
  getEnforcing: () => new Proxy({}, { get: () => () => undefined }),
}

export function requireNativeComponent() {
  return View
}

export function codegenNativeComponent() {
  return View
}

export function codegenNativeCommands() {
  return new Proxy({}, { get: () => () => undefined })
}

/** React Native's `Image.resolveAssetSource`, which react-native-web's `Image` lacks. */
export function resolveAssetSource(source: unknown) {
  if (typeof source === 'string') {
    return { uri: source }
  }
  return source
}

export const Image = Object.assign(ReactNativeWeb.Image, { resolveAssetSource })

/** Modules native code calls into (react-native-webview's Android messaging). Nothing native calls them here. */
export function registerCallableModule() {}

export const DevSettings = {
  reload: () => window.location.reload(),
  addMenuItem: () => undefined,
}

export const DynamicColorIOS = (colors: { light: string; dark: string }) =>
  window.matchMedia('(prefers-color-scheme: dark)').matches ? colors.dark : colors.light

export const PlatformColor = () => undefined

/**
 * Android's hardware back button, pressed from the shell's navigation bar or `web-sim back`.
 */
export const BackHandler = {
  addEventListener(type: string, handler: () => boolean | null | undefined) {
    const remove = type === 'hardwareBackPress' ? addBackListener(() => handler() === true) : () => undefined
    return { remove }
  },
  removeEventListener: () => undefined,
  exitApp: () => undefined,
}

type BarStyle = 'default' | 'light-content' | 'dark-content'

const STYLE_FOR_BAR: Record<BarStyle, StatusBarStyle> = {
  default: 'default',
  'light-content': 'light',
  'dark-content': 'dark',
}

/**
 * The status bar is drawn by the shell, so the component tells it what the app asked for.
 */
export function StatusBar({ barStyle, hidden }: { barStyle?: BarStyle; hidden?: boolean }) {
  useEffect(() => {
    setStatusBar({ style: barStyle === undefined ? undefined : STYLE_FOR_BAR[barStyle], hidden })
  }, [barStyle, hidden])
  return null
}

StatusBar.currentHeight = 0
StatusBar.setBarStyle = (style: BarStyle) => setStatusBar({ style: STYLE_FOR_BAR[style] })
StatusBar.setHidden = (hidden: boolean) => setStatusBar({ hidden })
StatusBar.setBackgroundColor = () => undefined
StatusBar.setTranslucent = () => undefined
StatusBar.setNetworkActivityIndicatorVisible = () => undefined
StatusBar.pushStackEntry = (props: { barStyle?: BarStyle; hidden?: boolean }) => {
  setStatusBar({ style: props.barStyle === undefined ? undefined : STYLE_FOR_BAR[props.barStyle], hidden: props.hidden })
  return props
}
StatusBar.popStackEntry = () => undefined
StatusBar.replaceStackEntry = (_: unknown, props: { barStyle?: BarStyle; hidden?: boolean }) =>
  StatusBar.pushStackEntry(props)

type AlertButton = { text?: string; onPress?: (value?: string) => void; style?: 'default' | 'cancel' | 'destructive' }

function toDialogButtons(buttons: AlertButton[] | undefined): AlertButton[] {
  return buttons !== undefined && buttons.length > 0 ? buttons : [{ text: 'OK' }]
}

/**
 * `Alert` draws the platform's alert in the shell; react-native-web's does nothing. Android shows at most three
 * buttons, as it does on a device.
 */
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[], options?: { cancelable?: boolean; onDismiss?: () => void }) {
    const list = toDialogButtons(buttons)
    void showDialog({
      kind: 'alert',
      title,
      message,
      buttons: list.map((button): DialogButton => ({ text: button.text ?? 'OK', style: button.style })),
    }).then(({ button }) => {
      if (button < 0) {
        options?.onDismiss?.()
        return
      }
      list[button]?.onPress?.()
    })
  },
  prompt(
    title: string,
    message?: string,
    callbackOrButtons?: ((text: string) => void) | AlertButton[],
    type: 'plain-text' | 'secure-text' | 'login-password' | 'default' = 'plain-text',
    defaultValue?: string,
  ) {
    const list: AlertButton[] =
      typeof callbackOrButtons === 'function'
        ? [{ text: 'Cancel', style: 'cancel' }, { text: 'OK', onPress: (text) => callbackOrButtons(text ?? '') }]
        : toDialogButtons(callbackOrButtons)
    void showDialog({
      kind: 'alert',
      title,
      message,
      buttons: list.map((button): DialogButton => ({ text: button.text ?? 'OK', style: button.style })),
      input: { secure: type === 'secure-text', defaultValue },
    }).then(({ button, text }) => list[button]?.onPress?.(text ?? ''))
  },
}

export const ActionSheetIOS = {
  showActionSheetWithOptions(
    options: { options: string[]; cancelButtonIndex?: number; destructiveButtonIndex?: number | number[]; title?: string; message?: string },
    callback: (index: number) => void,
  ) {
    const destructive = new Set([options.destructiveButtonIndex ?? []].flat())
    void showDialog({
      kind: 'action-sheet',
      title: options.title,
      message: options.message,
      buttons: options.options.map((text, index) => ({
        text,
        style: index === options.cancelButtonIndex ? 'cancel' : destructive.has(index) ? 'destructive' : 'default',
      })),
    }).then(({ button }) => callback(button < 0 ? (options.cancelButtonIndex ?? -1) : button))
  },
  showShareActionSheetWithOptions: () => undefined,
  dismissActionSheet: () => undefined,
}

/** Android's runtime permissions, by their `android.permission.*` name, for those the permissions plugin tracks. */
const ANDROID_PERMISSION_KINDS: Record<string, PermissionKind> = {
  CAMERA: 'camera',
  RECORD_AUDIO: 'microphone',
  ACCESS_FINE_LOCATION: 'location',
  ACCESS_COARSE_LOCATION: 'location',
  ACCESS_BACKGROUND_LOCATION: 'location-background',
  READ_CONTACTS: 'contacts',
  WRITE_CONTACTS: 'contacts',
  READ_CALENDAR: 'calendar',
  WRITE_CALENDAR: 'calendar',
  POST_NOTIFICATIONS: 'notifications',
  READ_MEDIA_IMAGES: 'photos',
  READ_MEDIA_VIDEO: 'photos',
  READ_EXTERNAL_STORAGE: 'photos',
  WRITE_EXTERNAL_STORAGE: 'photos',
}

const ANDROID_PERMISSION_NAMES = [
  ...Object.keys(ANDROID_PERMISSION_KINDS),
  'BLUETOOTH_CONNECT',
  'BLUETOOTH_SCAN',
  'READ_PHONE_STATE',
  'CALL_PHONE',
  'SEND_SMS',
  'BODY_SENSORS',
  'ACTIVITY_RECOGNITION',
]

type AndroidPermissionResult = 'granted' | 'denied' | 'never_ask_again'

function androidKind(permission: string): PermissionKind | undefined {
  return ANDROID_PERMISSION_KINDS[permission.replace(/^android\.permission\./, '')]
}

async function requestAndroidPermission(permission: string): Promise<AndroidPermissionResult> {
  const kind = androidKind(permission)
  if (kind === undefined) {
    return 'granted'
  }
  const { status, canAskAgain } = await requestPermission(kind)
  return status === 'granted' ? 'granted' : canAskAgain ? 'denied' : 'never_ask_again'
}

/**
 * Android's runtime permissions, answered from the permissions plugin, so they agree with Expo modules' permissions.
 * Permissions the plugin doesn't track are granted.
 */
export const PermissionsAndroid = {
  PERMISSIONS: Object.fromEntries(ANDROID_PERMISSION_NAMES.map((name) => [name, `android.permission.${name}`])),
  RESULTS: { GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again' } as const,
  check: (permission: string) => {
    const kind = androidKind(permission)
    return Promise.resolve(kind === undefined || getPermission(kind).granted)
  },
  request: requestAndroidPermission,
  async requestMultiple(permissions: string[]): Promise<Record<string, AndroidPermissionResult>> {
    const results: Record<string, AndroidPermissionResult> = {}
    for (const permission of permissions) {
      results[permission] = await requestAndroidPermission(permission)
    }
    return results
  },
}

/** Some libraries `import ReactNative from 'react-native'`, which Metro's interop answers with the whole module. */
export default {
  ...ReactNativeWeb,
  AccessibilityInfo,
  TurboModuleRegistry,
  requireNativeComponent,
  codegenNativeComponent,
  codegenNativeCommands,
  DevSettings,
  DynamicColorIOS,
  PlatformColor,
  BackHandler,
  StatusBar,
  Alert,
  ActionSheetIOS,
  PermissionsAndroid,
  Keyboard,
  KeyboardAvoidingView,
}
