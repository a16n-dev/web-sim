import { getState, setStatusBar, type StatusBarStyle } from 'web-sim/runtime'

/** A native stack screen's `statusBarStyle`, as react-native-screens takes it. */
export type ScreenStatusBarStyle = 'auto' | 'inverted' | 'light' | 'dark'

/**
 * What the app's native stacks ask of the status bar. On iOS react-native-screens asks the deepest focused screen that
 * sets `statusBarStyle` (`childViewControllerForStatusBarStyle`), falling back to its parents'; with none set, the
 * `StatusBar` components' style holds. So each stack reports how deep it is, whether it is on the focused path, and
 * what its focused screen asks; the deepest focused one that asks wins.
 */
type Request = { depth: number; focused: boolean; style: ScreenStatusBarStyle | undefined }

const requests = new Map<string, Request>()
let scheduled = false

/** Sets (or, with null, drops) one stack's request. */
export function requestStatusBarStyle(id: string, request: Request | null): void {
  if (request === null) {
    requests.delete(id)
  } else {
    requests.set(id, request)
  }
  // Once per batch of changes: a navigation commits several stacks at once.
  if (!scheduled) {
    scheduled = true
    queueMicrotask(apply)
  }
}

function apply(): void {
  scheduled = false
  let winner: Request | null = null
  for (const request of requests.values()) {
    if (request.focused && request.style !== undefined && (winner === null || request.depth >= winner.depth)) {
      winner = request
    }
  }
  setStatusBar({ screenStyle: winner === null ? null : resolve(winner.style!) })
}

/**
 * react-native-screens resolves `auto` and `inverted` from the appearance, never from the content under the bar:
 * only `UIStatusBarStyleDefault` follows the content.
 */
function resolve(style: ScreenStatusBarStyle): StatusBarStyle {
  if (style === 'inverted') {
    return getState().appAppearance === 'dark' ? 'dark' : 'light'
  }
  return style
}
