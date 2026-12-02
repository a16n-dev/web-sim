import { useEffect } from 'react'
import { View, type ViewProps } from 'react-native'
import { insets, screenSize, subscribe } from 'web-sim/runtime'

type InsetsChange = {
  nativeEvent: {
    insets: { top: number; right: number; bottom: number; left: number }
    frame: { x: number; y: number; width: number; height: number }
  }
}

/**
 * The provider's native view reports the device's insets for its orientation, and again when it rotates or the
 * device changes. The library's web provider reads CSS `env(safe-area-inset-*)`, which is zero in a frame.
 */
export function NativeSafeAreaProvider({
  children,
  style,
  onInsetsChange,
  ref,
}: ViewProps & { onInsetsChange: (event: InsetsChange) => void; ref?: React.Ref<never> }) {
  useEffect(() => {
    const report = () => {
      const { width, height } = screenSize()
      onInsetsChange({ nativeEvent: { insets: { ...insets() }, frame: { x: 0, y: 0, width, height } } })
    }
    report()
    window.addEventListener('resize', report)
    const unsubscribe = subscribe(report)
    return () => {
      window.removeEventListener('resize', report)
      unsubscribe()
    }
  }, [onInsetsChange])
  return (
    <View ref={ref} style={style}>
      {children}
    </View>
  )
}
