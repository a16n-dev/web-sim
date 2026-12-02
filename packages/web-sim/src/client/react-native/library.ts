import { useEffect } from 'react'
import { AccessibilityInfo as WebAccessibilityInfo, View } from 'react-native-web'
import { addBackListener, setStatusBar, type StatusBarStyle } from '../../runtime/index.ts'

export * from 'react-native-web'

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
  default: 'auto',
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
