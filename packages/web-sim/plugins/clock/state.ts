import { type ClockState, REAL_CLOCK } from 'web-sim/runtime'

/**
 * The phone's clock, set in the panel: the real time by default, or a time set, frozen or run faster. Its math is in
 * `web-sim/runtime` (`phoneNow`, `clockTime`), which the app's `Date`, the status bar and other plugins share.
 */
export type { ClockState }

export const INITIAL_CLOCK: ClockState = { ...REAL_CLOCK }

/** The speeds the panel offers. */
export const RATES = [1, 10, 60, 3600]
