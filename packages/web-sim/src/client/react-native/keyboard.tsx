import { Component, createRef, type ComponentProps, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native-web'
import { platform, plugin } from '../../runtime/index.ts'

/**
 * React Native's `Keyboard` and `KeyboardAvoidingView`, against the keyboard the `keyboard` plugin draws on the screen.
 * The plugin's shell side sends React Native's keyboard events with their payloads (iOS the `Will` and `Did` events,
 * Android only `Did`) and keeps `frame`, the settled keyboard's position, in its state. With the plugin left out the
 * keyboard never shows.
 *
 * The keyboard covers the app: it changes no insets and does not resize the window, on Android as under
 * edge-to-edge, so an app keeps clear of it with `KeyboardAvoidingView` or react-native-keyboard-controller.
 */

type KeyboardMetrics = { screenX: number; screenY: number; width: number; height: number }
type KeyboardEvent = { duration: number; easing: string; endCoordinates: KeyboardMetrics; startCoordinates?: KeyboardMetrics; isEventFromThisApp?: boolean }

const keyboard = () => plugin<{ frame: KeyboardMetrics | null }>('keyboard', { frame: null })

/** Taps the focused field out, as react-native-web's `TextInput` and any other field. */
function blurFocusedField(): void {
  const active = document.activeElement as HTMLElement | null
  if (active !== null && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
    active.blur()
  }
}

export const Keyboard = {
  addListener(eventName: string, listener: (event: KeyboardEvent) => void) {
    const remove = keyboard().on(eventName, (payload) => {
      // The shell keeps listeners from a document that has gone (an app reload).
      if (document.defaultView === null) {
        remove()
        return
      }
      listener(payload as KeyboardEvent)
    })
    return { remove }
  },
  removeListener() {},
  removeAllListeners() {},
  removeSubscription(subscription: { remove(): void }) {
    subscription.remove()
  },
  dismiss() {
    blurFocusedField()
  },
  isVisible(): boolean {
    return keyboard().get().frame !== null
  },
  metrics(): KeyboardMetrics | undefined {
    return keyboard().get().frame ?? undefined
  },
  scheduleLayoutAnimation() {},
}

const CURVES: Record<string, string> = {
  keyboard: 'cubic-bezier(0.32, 0.72, 0, 1)',
  easeIn: 'ease-in',
  easeOut: 'ease-out',
  easeInEaseOut: 'ease-in-out',
  linear: 'linear',
}

type Behavior = 'height' | 'position' | 'padding'

type KeyboardAvoidingViewProps = ComponentProps<typeof View> & {
  behavior?: Behavior
  contentContainerStyle?: ComponentProps<typeof View>['style']
  enabled?: boolean
  keyboardVerticalOffset?: number
  children?: ReactNode
}

type Layout = { x: number; y: number; width: number; height: number }

/**
 * React Native's `KeyboardAvoidingView`, ported: it measures how far the keyboard's top overlaps its own frame (from
 * `onLayout`, so relative to its parent, as on the device; `keyboardVerticalOffset` makes up the difference) and
 * takes that much off by `behavior`. The change animates with the keyboard event's duration and easing, as
 * `LayoutAnimation` does on the device; Android reports no duration, so there it jumps.
 */
export class KeyboardAvoidingView extends Component<KeyboardAvoidingViewProps, { bottom: number; transition: string | null }> {
  state = { bottom: 0, transition: null as string | null }
  private frame: Layout | null = null
  private initialFrameHeight = 0
  private event: KeyboardEvent | null = null
  private subscriptions: { remove(): void }[] = []
  viewRef = createRef<unknown>()

  private relativeKeyboardHeight(keyboardFrame: KeyboardMetrics): number {
    const frame = this.frame
    if (frame === null) {
      return 0
    }
    const keyboardY = keyboardFrame.screenY - (this.props.keyboardVerticalOffset ?? 0)
    if (this.props.behavior === 'height') {
      return Math.max(this.state.bottom + frame.y + frame.height - keyboardY, 0)
    }
    return Math.max(frame.y + frame.height - keyboardY, 0)
  }

  private update(): void {
    if (this.event === null) {
      this.setState({ bottom: 0 })
      return
    }
    const { duration, easing, endCoordinates } = this.event
    const bottom = this.relativeKeyboardHeight(endCoordinates)
    if (bottom === this.state.bottom) {
      return
    }
    const transition = duration > 0 && easing ? `${Math.max(duration, 10)}ms ${CURVES[easing] ?? CURVES.keyboard}` : null
    this.setState({ bottom, transition })
  }

  private onKeyboardChange = (event: KeyboardEvent) => {
    this.event = event
    this.update()
  }

  private onKeyboardHide = (event: KeyboardEvent) => {
    this.event = null
    const transition = event.duration > 0 && event.easing ? `${Math.max(event.duration, 10)}ms ${CURVES[event.easing] ?? CURVES.keyboard}` : null
    this.setState({ bottom: 0, transition })
  }

  private onLayout = (event: { nativeEvent: { layout: Layout } }) => {
    const previous = this.frame
    this.frame = event.nativeEvent.layout
    if (this.initialFrameHeight === 0) {
      this.initialFrameHeight = this.frame.height
    }
    if (previous === null || previous.height !== this.frame.height) {
      this.update()
    }
    ;(this.props.onLayout as ((event: unknown) => void) | undefined)?.(event)
  }

  componentDidMount() {
    const ios = platform() === 'ios'
    this.subscriptions = ios
      ? [Keyboard.addListener('keyboardWillHide', this.onKeyboardHide), Keyboard.addListener('keyboardWillShow', this.onKeyboardChange)]
      : [Keyboard.addListener('keyboardDidHide', this.onKeyboardHide), Keyboard.addListener('keyboardDidShow', this.onKeyboardChange)]
    const frame = Keyboard.metrics()
    if (frame !== undefined) {
      this.event = { duration: 0, easing: 'keyboard', endCoordinates: frame }
    }
  }

  componentWillUnmount() {
    this.subscriptions.forEach((subscription) => subscription.remove())
  }

  render() {
    const { behavior, children, contentContainerStyle, enabled = true, keyboardVerticalOffset: _offset, style, onLayout: _onLayout, ...props } = this.props
    const bottom = enabled ? this.state.bottom : 0
    const transition = this.state.transition
    const animated = (property: string) =>
      transition === null ? null : ({ transitionProperty: property, transitionDuration: transition.split(' ')[0], transitionTimingFunction: transition.slice(transition.indexOf(' ') + 1) } as object)
    const shared = { ref: this.viewRef as never, onLayout: this.onLayout as never, ...props }
    switch (behavior) {
      case 'height': {
        // React Native's `flex: 0`, which react-native-web would turn into a zero flex basis that ignores the height.
        const heightStyle = this.frame !== null && bottom > 0 ? { height: this.initialFrameHeight - bottom, flexGrow: 0, flexShrink: 0, flexBasis: 'auto' } : null
        return (
          <View {...shared} style={StyleSheet.compose(style, [heightStyle, animated('height')] as never)}>
            {children}
          </View>
        )
      }
      case 'position':
        return (
          <View {...shared} style={style}>
            <View style={StyleSheet.compose(contentContainerStyle, [{ bottom }, animated('bottom')] as never)}>{children}</View>
          </View>
        )
      case 'padding':
        return (
          <View {...shared} style={StyleSheet.compose(style, [{ paddingBottom: bottom }, animated('padding-bottom')] as never)}>
            {children}
          </View>
        )
      default:
        return (
          <View {...shared} style={style}>
            {children}
          </View>
        )
    }
  }
}
