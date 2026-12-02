/**
 * How the phone is held and what its other sensors sense, set in the motion panel. `expo-sensors` reads it; the
 * shell's rotation turns the phone on top of the pose.
 */
export type MotionState = {
  /** Degrees the top edge is raised from lying flat, face up: 0 flat, 90 upright, 180 flat face down. */
  pitch: number
  /** Degrees the phone is turned about its long axis, positive with the right edge down. */
  roll: number
  /** The compass heading the phone faces (its top edge lying flat, its back held up), in degrees from magnetic north. */
  yaw: number
  /** Air pressure in hPa. */
  pressure: number
  /** Ambient light in lux (Android's light sensor). */
  lux: number
  /** Steps counted on `stepsDay`. */
  steps: number
  /** The local date (YYYY-MM-DD) `steps` counts; another day's count reads as none today. */
  stepsDay: string
  /** A shake runs until this time, in ms since the epoch. */
  shakeUntil: number
  /** A walk runs until this time, in ms since the epoch. */
  walkUntil: number
}

export const INITIAL_MOTION: MotionState = {
  pitch: 70,
  roll: 0,
  yaw: 315,
  pressure: 1013.25,
  lux: 320,
  steps: 2400,
  stepsDay: '',
  shakeUntil: 0,
  walkUntil: 0,
}

export function localDay(time: number): string {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

/** Today's steps: the count, unless it was kept for another day. */
export function stepsToday(state: MotionState, now: number): number {
  return state.stepsDay === '' || state.stepsDay === localDay(now) ? state.steps : 0
}
