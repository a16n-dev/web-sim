/** The screen's sleep: what the app keeps awake with `expo-keep-awake`, and the auto-lock that dims and blanks it. */
export type KeepAwakeState = {
  /** The app's active keep-awake tags. While any is held the screen never sleeps. */
  tags: string[]
  /** Seconds without a press before the screen dims, then goes black. 0 never locks. */
  autoLock: number
  screen: 'on' | 'dim' | 'off'
  /** When the screen was last pressed or woken, in ms since the epoch. */
  idleSince: number
}

export const INITIAL_KEEP_AWAKE: KeepAwakeState = { tags: [], autoLock: 0, screen: 'on', idleSince: 0 }
