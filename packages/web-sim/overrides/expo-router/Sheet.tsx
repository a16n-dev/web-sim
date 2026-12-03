import { useEffect, useRef, useState, type ComponentRef, type Context, type ReactNode } from 'react'
import { Animated, Easing, Keyboard, PanResponder, Pressable, StyleSheet, View } from 'react-native'
import { getState } from 'web-sim/runtime'

type Insets = { top: number; right: number; bottom: number; left: number }

/**
 * react-native-safe-area-context, as the replaced NativeStackView imports it. This file is only imported by that one,
 * so its own bare imports resolve from web-sim's folder, where an installed web-sim has no such package; the
 * replacement's resolve from expo-router's, as the file it replaces does.
 */
export type SafeArea = { useInsets(): Insets; Context: Context<Insets | null> }

export type SheetOptions = {
  presentation?: string
  sheetAllowedDetents?: number[] | 'fitToContents'
  sheetGrabberVisible?: boolean
  sheetCornerRadius?: number
  gestureEnabled?: boolean
  contentStyle?: unknown
}

/**
 * Whether a native stack screen is presented as a sheet on the simulated platform, as react-native-screens presents
 * it: on iOS `modal` and `pageSheet` are page sheets and `formSheet` a sheet with detents; on Android only
 * `formSheet` is a bottom sheet (`modal` covers the screen there).
 */
export function sheetKind(presentation: string | undefined): 'page' | 'form' | null {
  const ios = getState().device.platform === 'ios'
  if (presentation === 'formSheet') {
    return 'form'
  }
  if (ios && (presentation === 'modal' || presentation === 'pageSheet')) {
    return 'page'
  }
  return null
}

const DURATION = 380
/** How far down from its top edge a sheet can be dragged by: its grabber and its header. */
const DRAG_ZONE = 72

/**
 * A screen presented as a sheet: it slides up over a dimmed copy of the screen under it, with rounded top corners.
 * A page sheet stops short of the status bar; a form sheet is as tall as its first detent (a fraction of the screen,
 * or its content with `fitToContents`). Dragging its top (the grabber and the header) down past a third of it, or
 * flicking it, dismisses it, unless `gestureEnabled` is false; tapping the dimmed screen dismisses a form sheet.
 * Inside it the safe area has no top inset, as a sheet's view controller has none, and a form sheet that doesn't
 * reach the bottom has no bottom inset either.
 */
export function Sheet({ kind, options, safeArea, onDismiss, children }: { kind: 'page' | 'form'; options: SheetOptions; safeArea: SafeArea; onDismiss: () => void; children: ReactNode }) {
  const insets = safeArea.useInsets()
  const InsetsProvider = safeArea.Context.Provider
  const { device } = getState()
  const ios = device.platform === 'ios'
  const [frameHeight, setFrameHeight] = useState(0)
  const [contentHeight, setContentHeight] = useState(0)
  const offset = useRef(new Animated.Value(10000)).current
  const shown = useRef(false)
  const grabHeight = useRef(0)
  /** Where the sheet's top is in the window, for a drag to start only on its top: the grabber and the header. */
  const sheetTop = useRef(0)
  const frame = useRef<ComponentRef<typeof View>>(null)
  const frameTop = useRef(0)
  const dragEnabled = options.gestureEnabled !== false
  const lift = useRef(new Animated.Value(0)).current

  // A form sheet rides up on the keyboard, as UISheetPresentationController and Android's bottom sheet move it.
  useEffect(() => {
    if (kind !== 'form') {
      return
    }
    const move = (to: number, duration: number) => Animated.timing(lift, { toValue: to, duration: duration || 250, easing: Easing.bezier(0.2, 0.9, 0.3, 1), useNativeDriver: false }).start()
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', (event) => move(-event.endCoordinates.height, event.duration))
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', (event) => move(0, event.duration))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [kind, ios, lift])

  const detents = options.sheetAllowedDetents
  const fit = kind === 'form' && detents === 'fitToContents'
  const fraction = kind === 'form' && Array.isArray(detents) && detents.length > 0 ? Math.min(1, Math.max(0, detents[0]!)) : 1
  const top = ios ? insets.top + 10 : insets.top
  const fullHeight = Math.max(0, frameHeight - top)
  const height = fit ? Math.min(fullHeight, contentHeight + insets.bottom) : Math.round(fullHeight * fraction)
  const reachesTop = !fit && fraction >= 1
  const radius = options.sheetCornerRadius ?? (ios ? (Number.parseFloat(device.osVersion) >= 26 ? 34 : 10) : 28)
  const grabber = options.sheetGrabberVisible ?? (kind === 'form' && !ios)

  // Slides up once it knows how tall it is.
  useEffect(() => {
    if (height <= 0 || shown.current) {
      return
    }
    shown.current = true
    offset.setValue(height)
    Animated.timing(offset, { toValue: 0, duration: DURATION, easing: Easing.bezier(0.2, 0.9, 0.3, 1), useNativeDriver: false }).start()
  }, [height, offset])

  const dismiss = () => {
    Animated.timing(offset, { toValue: height, duration: 250, easing: Easing.in(Easing.quad), useNativeDriver: false }).start(onDismiss)
  }

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_event, gesture) =>
        dragEnabled && gesture.y0 - sheetTop.current < DRAG_ZONE && gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
      onPanResponderMove: (_event, gesture) => offset.setValue(Math.max(0, gesture.dy)),
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dy > grabHeight.current / 3 || gesture.vy > 1) {
          Animated.timing(offset, { toValue: grabHeight.current, duration: 200, useNativeDriver: false }).start(onDismissRef.current)
        } else {
          Animated.spring(offset, { toValue: 0, useNativeDriver: false, bounciness: 0 }).start()
        }
      },
      onPanResponderTerminate: () => Animated.spring(offset, { toValue: 0, useNativeDriver: false, bounciness: 0 }).start(),
    }),
  ).current
  const onDismissRef = useRef(onDismiss)
  onDismissRef.current = onDismiss
  grabHeight.current = height
  sheetTop.current = frameTop.current + frameHeight - height

  const dim = offset.interpolate({ inputRange: [0, Math.max(1, height)], outputRange: [1, 0], extrapolate: 'clamp' })
  return (
    <View
      ref={frame}
      style={StyleSheet.absoluteFill}
      onLayout={(event) => {
        setFrameHeight(event.nativeEvent.layout.height)
        frame.current?.measureInWindow((_x, y) => (frameTop.current = y))
      }}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, { opacity: dim }]}>
        <Pressable accessibilityLabel="Dismiss" style={StyleSheet.absoluteFill} disabled={kind !== 'form'} onPress={dismiss} />
      </Animated.View>
      {frameHeight > 0 && (
        <Animated.View
          style={[
            styles.sheet,
            { height: fit && contentHeight === 0 ? undefined : height, maxHeight: fullHeight, borderTopLeftRadius: radius, borderTopRightRadius: radius, transform: [{ translateY: Animated.add(offset, lift) }] },
            options.contentStyle as object,
          ]}>
          <InsetsProvider value={{ ...insets, top: 0, bottom: reachesTop || fraction >= 1 || fit ? insets.bottom : 0 }}>
            <View {...pan.panHandlers} style={fit ? undefined : styles.fill} onLayout={fit ? (event) => setContentHeight(event.nativeEvent.layout.height) : undefined}>
              {children}
              {grabber && (
                <View pointerEvents="none" style={styles.grabberArea}>
                  <View style={[styles.grabber, { backgroundColor: ios ? 'rgba(127,127,127,0.5)' : 'rgba(73,69,79,0.4)' }]} />
                </View>
              )}
            </View>
          </InsetsProvider>
        </Animated.View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  dim: { backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' },
  fill: { flex: 1 },
  grabberArea: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center', paddingTop: 5 },
  grabber: { width: 36, height: 5, borderRadius: 3 },
})
