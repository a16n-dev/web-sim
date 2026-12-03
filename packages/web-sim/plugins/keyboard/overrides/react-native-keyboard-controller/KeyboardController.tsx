import { type ComponentProps, type ComponentRef, createContext, forwardRef, type PropsWithChildren, type Ref, useContext, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Animated as RNAnimated, Easing as RNEasing, Pressable, ScrollView, type StyleProp, Text, useWindowDimensions, View, type ViewStyle } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { getState, platform, plugin, useSimState } from 'web-sim/runtime'
import { INITIAL_KEYBOARD, type KeyboardState as PluginKeyboardState, TIMING } from '../../state.ts'

/**
 * react-native-keyboard-controller, driven by the keyboard the `keyboard` plugin draws. Its web build does nothing;
 * this one follows the plugin's state: `shown` and `height` as the keyboard starts to slide, `frame` once it has
 * settled. Values animate with the drawn keyboard's own duration and curve, so views that follow it move with it.
 *
 * The library's files are not run through the worklets Babel plugin, so animated styles list their dependencies, shared values among them.
 *
 * `OverKeyboardView` draws in the app, which sits under the keyboard; on a device it draws over the keyboard.
 */

const keyboard = () => plugin<PluginKeyboardState>('keyboard', INITIAL_KEYBOARD)

function timing() {
  return TIMING[platform()]
}

function reanimatedTiming() {
  const { drawnMs, bezier } = timing()
  return { duration: drawnMs, easing: Easing.bezier(bezier[0], bezier[1], bezier[2], bezier[3]) }
}

/** The CSS-style cubic Bézier `timing().bezier`, as a function of time from 0 to 1. */
function curve(t: number): number {
  const [x1, y1, x2, y2] = timing().bezier
  const at = (a: number, b: number, s: number) => 3 * a * s * (1 - s) ** 2 + 3 * b * s ** 2 * (1 - s) + s ** 3
  let low = 0
  let high = 1
  let s = t
  for (let i = 0; i < 20; i++) {
    s = (low + high) / 2
    if (at(x1, x2, s) < t) {
      low = s
    } else {
      high = s
    }
  }
  return at(y1, y2, s)
}

type Motion = { height: number; progress: number; duration: number; target: number }

/**
 * Calls `onStart`, `onMove` on every frame of the keyboard's slide, and `onEnd`, as the library's keyboard handlers
 * are called.
 */
function useKeyboardMotion(handlers: { onStart?: (event: Motion) => void; onMove?: (event: Motion) => void; onEnd?: (event: Motion) => void }) {
  const latest = useRef(handlers)
  latest.current = handlers
  useEffect(() => {
    let frame = 0
    const stop = keyboard().watch((next, previous) => {
      const from = previous.shown ? previous.height : 0
      const to = next.shown ? next.height : 0
      if (from === to) {
        return
      }
      cancelAnimationFrame(frame)
      const { drawnMs } = timing()
      const event = (height: number): Motion => ({ height, progress: next.height > 0 ? height / next.height : 0, duration: drawnMs, target: 1 })
      latest.current.onStart?.(event(to))
      const started = performance.now()
      const step = () => {
        const t = Math.min(1, (performance.now() - started) / drawnMs)
        const height = from + (to - from) * curve(t)
        latest.current.onMove?.(event(height))
        if (t < 1) {
          frame = requestAnimationFrame(step)
        } else {
          latest.current.onEnd?.(event(to))
        }
      }
      frame = requestAnimationFrame(step)
    })
    return () => {
      stop()
      cancelAnimationFrame(frame)
    }
  }, [])
}

function blurFocusedField() {
  const active = document.activeElement as HTMLElement | null
  if (active !== null && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
    active.blur()
  }
}

type KeyboardEventData = { height: number; duration: number; timestamp: number; target: number; type: string; appearance: 'light' | 'dark' }

/**
 * The library's `appearance`, always `light` or `dark`. iOS reports the field's `keyboardAppearance`, and for
 * `default` the app's appearance; Android reports the app's.
 */
function keyboardAppearance(state: PluginKeyboardState, appAppearance: 'light' | 'dark'): 'light' | 'dark' {
  const pinned = platform() === 'ios' ? state.field?.appearance : undefined
  return pinned === 'light' || pinned === 'dark' ? pinned : appAppearance
}

function eventData(state: PluginKeyboardState, height: number, appAppearance = getState().appAppearance): KeyboardEventData {
  return {
    height,
    duration: timing().drawnMs,
    timestamp: Date.now(),
    target: 1,
    type: state.field?.keyboardType ?? 'default',
    appearance: keyboardAppearance(state, appAppearance),
  }
}

/**
 * The library's events on both platforms, as it sends them: `Will` as the keyboard starts to move, `Did` when it
 * stops.
 */
export const KeyboardEvents = {
  addListener(name: string, listener: (event: KeyboardEventData) => void) {
    const remove = keyboard().watch((next, previous) => {
      if (document.defaultView === null) {
        remove()
        return
      }
      if (name === 'keyboardWillShow' && next.shown && (!previous.shown || next.height !== previous.height)) {
        listener(eventData(next, next.height))
      } else if (name === 'keyboardWillHide' && !next.shown && previous.shown) {
        listener(eventData(next, 0))
      } else if (name === 'keyboardDidShow' && next.frame !== null && next.frame !== previous.frame) {
        listener(eventData(next, next.frame.height))
      } else if (name === 'keyboardDidHide' && next.frame === null && previous.frame !== null) {
        listener(eventData(next, 0))
      }
    })
    return { remove }
  },
}

const NOOP = () => {}
const NOOP_EVENTS = { addListener: () => ({ remove: NOOP }) }

export const FocusedInputEvents = NOOP_EVENTS
export const WindowDimensionsEvents = NOOP_EVENTS

export const KeyboardControllerNative = {
  setDefaultMode: NOOP,
  setInputMode: NOOP,
  preload: NOOP,
  setTranslucent: NOOP,
  dismiss: blurFocusedField,
  setFocusTo: NOOP,
  viewPositionInWindow: () => Promise.resolve({ x: 0, y: 0, width: 0, height: 0 }),
  addListener: NOOP,
  removeListeners: NOOP,
  getConstants: () => ({ keyboardBorderRadius: 0 }),
}

export const KeyboardController = {
  /** Blurs the field and resolves once the keyboard has gone, or at once if it was not up. */
  dismiss: (options?: { keepFocus?: boolean }) =>
    new Promise<void>((resolve) => {
      if (keyboard().get().frame === null && !keyboard().get().shown) {
        if (options?.keepFocus !== true) {
          blurFocusedField()
        }
        resolve()
        return
      }
      const subscription = KeyboardEvents.addListener('keyboardDidHide', () => {
        subscription.remove()
        resolve()
      })
      blurFocusedField()
    }),
  isVisible: () => keyboard().get().frame !== null,
  state: () => {
    const state = keyboard().get()
    return eventData(state, state.frame?.height ?? 0)
  },
  setInputMode: NOOP,
  setDefaultMode: NOOP,
  setFocusTo: NOOP,
  preload: NOOP,
  setTranslucent: NOOP,
}

export const AndroidSoftInputModes = {
  SOFT_INPUT_ADJUST_NOTHING: 48,
  SOFT_INPUT_ADJUST_PAN: 32,
  SOFT_INPUT_ADJUST_RESIZE: 16,
  SOFT_INPUT_ADJUST_UNSPECIFIED: 0,
  SOFT_INPUT_IS_FORWARD_NAVIGATION: 256,
  SOFT_INPUT_MASK_ADJUST: 240,
  SOFT_INPUT_MASK_STATE: 15,
  SOFT_INPUT_MODE_CHANGED: 512,
  SOFT_INPUT_STATE_ALWAYS_HIDDEN: 3,
  SOFT_INPUT_STATE_ALWAYS_VISIBLE: 5,
  SOFT_INPUT_STATE_HIDDEN: 2,
  SOFT_INPUT_STATE_UNCHANGED: 1,
  SOFT_INPUT_STATE_UNSPECIFIED: 0,
  SOFT_INPUT_STATE_VISIBLE: 4,
} as const

export const KEYBOARD_BORDER_RADIUS = 0
export const KEYBOARD_HAS_ROUNDED_CORNERS = false

export const KeyboardControllerView = View
export const KeyboardControllerViewCommands = { synchronizeFocusedInputLayout: NOOP }
export const KeyboardGestureArea = View
export const RCTOverKeyboardView = View
export const KeyboardBackgroundView = View
export const RCTKeyboardExtender = View
export const ClippingScrollView = View
export const RCTKeyboardToolbarGroupView = View

export const KeyboardContext = createContext({ enabled: true })
export const useKeyboardContext = () => useContext(KeyboardContext)

export function KeyboardProvider({ children }: PropsWithChildren) {
  return children
}

export function useResizeMode() {}

export function useKeyboardController() {
  return { setEnabled: NOOP, enabled: true }
}

export function useKeyboardHandler(handler: { onStart?: (event: Motion) => void; onMove?: (event: Motion) => void; onEnd?: (event: Motion) => void }, _deps?: unknown[]) {
  useKeyboardMotion(handler)
}

export const useGenericKeyboardHandler = useKeyboardHandler

export function useReanimatedFocusedInput() {
  const input = useSharedValue(null)
  return { input, update: async () => {} }
}

export function useFocusedInputHandler() {}

export { useWindowDimensions }

/** `height` runs from 0 to minus the keyboard's height and `progress` from 0 to 1, with the keyboard's slide. */
export function useReanimatedKeyboardAnimation() {
  const state = keyboard().use()
  const animatedHeight = useSharedValue(state.shown ? -state.height : 0)
  const progress = useSharedValue(state.shown ? 1 : 0)
  useEffect(() => {
    animatedHeight.value = withTiming(state.shown ? -state.height : 0, reanimatedTiming())
    progress.value = withTiming(state.shown ? 1 : 0, reanimatedTiming())
  }, [state.shown, state.height, animatedHeight, progress])
  return { height: animatedHeight, progress }
}

/** The same, as `Animated` values. */
export function useKeyboardAnimation() {
  const state = keyboard().use()
  const height = useRef(new RNAnimated.Value(state.shown ? -state.height : 0)).current
  const progress = useRef(new RNAnimated.Value(state.shown ? 1 : 0)).current
  useEffect(() => {
    const { drawnMs, bezier } = timing()
    const easing = RNEasing.bezier(bezier[0], bezier[1], bezier[2], bezier[3])
    RNAnimated.parallel([
      RNAnimated.timing(height, { toValue: state.shown ? -state.height : 0, duration: drawnMs, easing, useNativeDriver: false }),
      RNAnimated.timing(progress, { toValue: state.shown ? 1 : 0, duration: drawnMs, easing, useNativeDriver: false }),
    ]).start()
  }, [state.shown, state.height, height, progress])
  return { height, progress }
}

export function useKeyboardState<T = KeyboardEventData & { isVisible: boolean }>(selector?: (state: KeyboardEventData & { isVisible: boolean }) => T): T {
  const state = keyboard().use()
  const { appAppearance } = useSimState()
  const value = { ...eventData(state, state.frame?.height ?? 0, appAppearance), isVisible: state.frame !== null }
  return selector === undefined ? (value as T) : selector(value)
}

export const KeyboardState = { UNKNOWN: 0, OPENING: 1, OPEN: 2, CLOSING: 3, CLOSED: 4 } as const

export function useAnimatedKeyboard() {
  const height = useSharedValue(0)
  const state = useSharedValue<number>(KeyboardState.UNKNOWN)
  useKeyboardMotion({
    onStart: (event) => {
      state.value = event.height > 0 ? KeyboardState.OPENING : KeyboardState.CLOSING
    },
    onMove: (event) => {
      height.value = event.height
    },
    onEnd: (event) => {
      state.value = event.height > 0 ? KeyboardState.OPEN : KeyboardState.CLOSED
      height.value = event.height
    },
  })
  return { height, state }
}

type KeyboardAvoidingViewProps = ComponentProps<typeof View> & {
  behavior?: 'padding' | 'height' | 'position' | 'translate-with-padding'
  keyboardVerticalOffset?: number
  enabled?: boolean
  contentContainerStyle?: StyleProp<ViewStyle>
}

/**
 * Takes off as much of its bottom as the keyboard covers, measured in the window, which is the screen, so
 * `keyboardVerticalOffset` is not needed to make up for a header.
 */
export const KeyboardAvoidingView = forwardRef(function KeyboardAvoidingView(
  { behavior = 'padding', keyboardVerticalOffset: _offset, enabled = true, contentContainerStyle, style, children, onLayout, ...props }: KeyboardAvoidingViewProps,
  ref: Ref<ComponentRef<typeof View>>,
) {
  const { height } = useReanimatedKeyboardAnimation()
  const gap = useSharedValue(0)
  const element = useRef<HTMLElement | null>(null)
  const measure = () => {
    const rect = element.current?.getBoundingClientRect?.()
    if (rect !== undefined) {
      gap.value = Math.max(0, window.innerHeight - rect.bottom)
    }
  }
  const avoidStyle = useAnimatedStyle(() => {
    const overlap = enabled ? Math.max(0, -height.value - gap.value) : 0
    return behavior === 'position' ? { transform: [{ translateY: -overlap }] } : { paddingBottom: overlap }
  }, [enabled, behavior, height, gap])
  const setRef = (node: ComponentRef<typeof View> | null) => {
    element.current = node as unknown as HTMLElement | null
    if (typeof ref === 'function') {
      ref(node)
    } else if (ref !== null) {
      ref.current = node
    }
  }
  return (
    <Animated.View
      ref={setRef as never}
      style={[style, behavior === 'position' ? null : avoidStyle]}
      onLayout={(event) => {
        measure()
        onLayout?.(event)
      }}
      {...props}
    >
      {behavior === 'position' ? <Animated.View style={[contentContainerStyle, avoidStyle]}>{children}</Animated.View> : children}
    </Animated.View>
  )
})

type KeyboardStickyViewProps = ComponentProps<typeof View> & { offset?: { closed?: number; opened?: number }; enabled?: boolean }

export function KeyboardStickyView({ offset = {}, enabled = true, style, children, ...props }: KeyboardStickyViewProps) {
  const { height, progress } = useReanimatedKeyboardAnimation()
  const closed = offset.closed ?? 0
  const opened = offset.opened ?? 0
  const stickyStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: enabled ? height.value + closed + (opened - closed) * progress.value : closed }],
  }), [enabled, closed, opened, height, progress])
  return (
    <Animated.View style={[style, stickyStyle]} {...props}>
      {children}
    </Animated.View>
  )
}

const OVER_KEYBOARD_STYLE = { position: 'fixed', top: 0, right: 0, bottom: 0, left: 0, zIndex: 2147483647 } as unknown as ViewStyle

export function OverKeyboardView({ visible, children }: PropsWithChildren<{ visible: boolean }>) {
  if (!visible) {
    return null
  }
  return createPortal(
    <View pointerEvents="box-none" style={OVER_KEYBOARD_STYLE}>
      {children}
    </View>,
    document.body,
  )
}

export function KeyboardExtender({ enabled = true, children }: PropsWithChildren<{ enabled?: boolean }>) {
  return enabled ? <KeyboardStickyView style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>{children}</KeyboardStickyView> : null
}

type ToolbarColors = { primary: string; disabled: string; background: string; ripple: string }
type KeyboardToolbarTheme = { light: ToolbarColors; dark: ToolbarColors }

/** The library's colors: iOS's native ones (`link`, `label`, the system grays) on iOS, its own elsewhere. */
const IOS_TOOLBAR_THEME: KeyboardToolbarTheme = {
  light: { primary: '#007aff', disabled: '#d1d1d6', background: '#f8f8f8', ripple: '#bcbcbcbc' },
  dark: { primary: '#ffffff', disabled: '#8e8e93', background: '#555756', ripple: '#F8F8F888' },
}
const OTHER_TOOLBAR_THEME: KeyboardToolbarTheme = {
  light: { primary: '#2c2c2c', disabled: '#B0BEC5', background: '#f3f3f4', ripple: '#bcbcbcbc' },
  dark: { primary: '#fafafa', disabled: '#707070', background: '#2C2C2E', ripple: '#F8F8F888' },
}

export const DefaultKeyboardToolbarTheme: KeyboardToolbarTheme = {
  get light() {
    return (platform() === 'ios' ? IOS_TOOLBAR_THEME : OTHER_TOOLBAR_THEME).light
  },
  get dark() {
    return (platform() === 'ios' ? IOS_TOOLBAR_THEME : OTHER_TOOLBAR_THEME).dark
  },
}

type KeyboardToolbarProps = {
  content?: React.ReactNode
  doneText?: string
  showArrows?: boolean
  onDoneCallback?: () => void
  offset?: { closed?: number; opened?: number }
  enabled?: boolean
  theme?: KeyboardToolbarTheme
  /** Hex alpha appended to the background, as the library does: `FF` is opaque. */
  opacity?: string
}

/**
 * The toolbar over the keyboard: what the app puts in it, and Done. Its colors follow the keyboard's appearance, as
 * the library's do: the field's `keyboardAppearance`, or the app's appearance.
 */
export function KeyboardToolbar({ content, doneText = 'Done', onDoneCallback, offset, enabled = true, theme = DefaultKeyboardToolbarTheme, opacity = 'FF' }: KeyboardToolbarProps) {
  const state = keyboard().use()
  const { appAppearance } = useSimState()
  if (!enabled || !state.shown) {
    return null
  }
  const colors = theme[keyboardAppearance(state, appAppearance)]
  return (
    <KeyboardStickyView offset={offset} style={[TOOLBAR_STYLE.bar, { backgroundColor: `${colors.background}${opacity}` }]}>
      <View style={TOOLBAR_STYLE.content}>{content}</View>
      <Pressable
        onPress={() => {
          onDoneCallback?.()
          blurFocusedField()
        }}
      >
        <Text style={[TOOLBAR_STYLE.done, { color: colors.primary }]}>{doneText}</Text>
      </Pressable>
    </KeyboardStickyView>
  )
}

const TOOLBAR_STYLE = {
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 42, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16 } as ViewStyle,
  content: { flex: 1 } as ViewStyle,
  done: { fontWeight: '600' as const, fontSize: 15 },
}

KeyboardToolbar.Background = () => null
KeyboardToolbar.Content = ({ children }: PropsWithChildren) => children
KeyboardToolbar.Prev = () => null
KeyboardToolbar.Next = () => null
KeyboardToolbar.Done = () => null

export function KeyboardEffects() {
  return null
}

type KeyboardScrollViewProps = ComponentProps<typeof ScrollView> & {
  bottomOffset?: number
  disableScrollOnKeyboardHide?: boolean
  enabled?: boolean
  extraKeyboardSpace?: number
  keyboardLiftBehavior?: string
}

function KeyboardSpacer({ lift, extra }: { lift: boolean; extra: number }) {
  const { height } = useReanimatedKeyboardAnimation()
  const spacerStyle = useAnimatedStyle(() => ({ height: lift ? Math.max(0, -height.value + extra) : 0 }), [lift, extra, height])
  return <Animated.View style={spacerStyle} />
}

/** Leaves room under its content for the keyboard and scrolls the focused field into view once it has opened. */
function KeyboardScrollView(
  { bottomOffset = 0, disableScrollOnKeyboardHide: _disable, enabled = true, extraKeyboardSpace = 0, keyboardLiftBehavior, children, ...props }: KeyboardScrollViewProps,
  ref: Ref<ComponentRef<typeof ScrollView>>,
) {
  const { shown } = keyboard().use()
  const lift = enabled && keyboardLiftBehavior !== 'never'
  useEffect(() => {
    if (!shown || !lift) {
      return
    }
    const timer = setTimeout(() => {
      const active = document.activeElement as HTMLElement | null
      const { height } = keyboard().get()
      if (active === null || active === document.body) {
        return
      }
      const rect = active.getBoundingClientRect()
      const limit = window.innerHeight - height - bottomOffset
      const scroller = active.closest('[data-keyboard-should-persist-taps]') as HTMLElement | null
      if (rect.bottom > limit && scroller !== null) {
        scroller.scrollBy({ top: rect.bottom - limit, behavior: 'smooth' })
      }
    }, timing().drawnMs)
    return () => clearTimeout(timer)
  }, [shown, lift, bottomOffset])
  return (
    <ScrollView ref={ref} {...props}>
      {children}
      <KeyboardSpacer lift={lift} extra={extraKeyboardSpace} />
    </ScrollView>
  )
}

export const KeyboardAwareScrollView = forwardRef(KeyboardScrollView)
export const KeyboardChatScrollView = forwardRef(KeyboardScrollView)
