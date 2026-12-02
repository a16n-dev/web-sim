/** The screen's brightness: the system's level, set in the panel, and the level the app sets with `expo-brightness`. */
export type BrightnessState = {
  /** The system's level, 0 to 1. */
  system: number
  /**
   * The level the app set this run, 0 to 1, or null. On Android it is the app's window brightness, which overrides the
   * system's level until the app restarts or restores it. On iOS the app sets the system's level, so this is a record.
   */
  app: number | null
  /** Android's automatic or manual brightness. */
  mode: 'automatic' | 'manual'
}

export const INITIAL_BRIGHTNESS: BrightnessState = { system: 0.5, app: null, mode: 'automatic' }

/** The screen's level: the app's window brightness on Android while it holds one, else the system's. */
export function screenLevel(state: BrightnessState, platform: 'ios' | 'android'): number {
  return platform === 'android' && state.app !== null ? state.app : state.system
}
