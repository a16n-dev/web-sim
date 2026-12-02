import { useEffect } from 'react'
import { getState, setStatusBar } from 'web-sim/runtime'

type Style = 'auto' | 'inverted' | 'light' | 'dark'

/**
 * `light` means light content, for dark backgrounds. `inverted` is the opposite of what `auto` would pick.
 */
function resolve(style: Style): 'auto' | 'light' | 'dark' {
  if (style === 'inverted') {
    return getState().appAppearance === 'dark' ? 'dark' : 'light'
  }
  return style
}

export function StatusBar({ style = 'auto', hidden }: { style?: Style; hidden?: boolean }) {
  useEffect(() => {
    setStatusBar({ style: resolve(style), hidden })
  }, [style, hidden])
  return null
}

export function setStatusBarStyle(style: Style) {
  setStatusBar({ style: resolve(style) })
}

export function setStatusBarHidden(hidden: boolean) {
  setStatusBar({ hidden })
}

export function setStatusBarBackgroundColor() {}
export function setStatusBarNetworkActivityIndicatorVisible() {}
export function setStatusBarTranslucent() {}

/**
 * The edge of iPhone Duo's vertical status bar (iOS 27.1). No simulated device has one, so the bar is always
 * horizontal. expo-router's headers read it from version 58.
 */
export function useVerticalBarEdgeIOS(): null {
  return null
}

StatusBar.getVerticalBarEdgeIOS = (): null => null
StatusBar.setVerticalBarBehaviorIOS = () => {}
