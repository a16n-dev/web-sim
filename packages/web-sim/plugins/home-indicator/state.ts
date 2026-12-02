/**
 * The iPhone's home indicator: whether the app asks for it auto-hidden (`prefersHomeIndicatorAutoHidden`), what the
 * panel or the CLI forces, and whether it shows right now.
 */
export type HomeIndicatorState = {
  /** The app's focused screen prefers the indicator auto-hidden. */
  appAutoHidden: boolean
  /**
   * `app` follows the app. `visible` and `auto-hide` force what an app could ask for; `hidden` takes the indicator away
   * altogether, which no app can, for clean screenshots.
   */
  mode: 'app' | 'visible' | 'auto-hide' | 'hidden'
  /** Whether it shows now: auto-hidden, it fades out a few seconds after the last touch and comes back on the next. */
  shown: boolean
  /** When it last came back, in ms since the epoch. */
  shownSince: number
}

export const INITIAL_HOME_INDICATOR: HomeIndicatorState = { appAutoHidden: false, mode: 'app', shown: true, shownSince: 0 }

/** How long an auto-hidden indicator stays after a touch. */
export const HIDE_AFTER_MS = 3000

export function autoHides(state: HomeIndicatorState): boolean {
  return state.mode === 'auto-hide' || (state.mode === 'app' && state.appAutoHidden)
}

/** Whether the indicator is drawn now. */
export function indicatorShown(state: HomeIndicatorState): boolean {
  return state.mode !== 'hidden' && (state.shown || !autoHides(state))
}
