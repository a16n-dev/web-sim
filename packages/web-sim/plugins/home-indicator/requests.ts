import { plugin } from 'web-sim/runtime'
import { type HomeIndicatorState, INITIAL_HOME_INDICATOR } from './state.ts'

/**
 * What the app's navigators ask of the home indicator. On iOS the deepest focused view controller decides
 * (`childForHomeIndicatorAutoHidden`), so each navigator reports how deep it is, whether it is on the focused path, and
 * what its focused screen asks; the deepest focused one wins.
 */
type Request = { depth: number; focused: boolean; autoHidden: boolean | undefined; source: string }

const requests = new Map<string, Request>()
let scheduled = false

const homeIndicator = () => plugin<HomeIndicatorState>('home-indicator', INITIAL_HOME_INDICATOR)

/** Sets (or, with null, drops) one navigator's request. */
export function requestAutoHidden(id: string, request: Request | null): void {
  if (request === null) {
    requests.delete(id)
  } else {
    requests.set(id, request)
  }
  // Once per batch of changes: a navigation commits several navigators at once.
  if (!scheduled) {
    scheduled = true
    queueMicrotask(apply)
  }
}

function apply(): void {
  scheduled = false
  let winner: Request | null = null
  for (const request of requests.values()) {
    if (request.focused && (winner === null || request.depth >= winner.depth)) {
      winner = request
    }
  }
  const autoHidden = winner?.autoHidden ?? false
  if (autoHidden !== homeIndicator().get().appAutoHidden) {
    homeIndicator().set({ appAutoHidden: autoHidden })
    homeIndicator().log(
      'autoHide',
      autoHidden ? `App prefers the home indicator auto-hidden (${winner?.source})` : 'App lets the home indicator show',
      { autoHidden, source: winner?.source ?? null },
      { level: 'info' },
    )
  }
}
