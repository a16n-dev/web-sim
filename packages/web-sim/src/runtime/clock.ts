import { getHost } from './index.ts'
import { toWallTime } from './timezone.ts'

/**
 * The phone's clock, which the clock plugin sets: the time the app's `Date` reads, the status bar shows and
 * notifications fire at. It runs from an anchor: at the real time `anchorReal` the phone read `anchorPhone`, and since
 * then it has run at `rate` (or stood still, when frozen). The default anchors are 0 at rate 1: the real time.
 */
export type ClockState = {
  frozen: boolean
  /** A real time, in ms since the epoch. */
  anchorReal: number
  /** What the phone read at `anchorReal`. */
  anchorPhone: number
  /** Phone milliseconds per real millisecond. */
  rate: number
}

export const REAL_CLOCK: ClockState = { frozen: false, anchorReal: 0, anchorPhone: 0, rate: 1 }

declare global {
  interface Window {
    /** The real `Date.now`, kept by the clock plugin before it makes the app's `Date.now` read the phone's clock. */
    __webSimRealNow?: () => number
  }
}

/** The real time, never the phone's: for timing that runs on real time, and for times the shell compares. */
export function realNow(): number {
  return typeof window !== 'undefined' && window.__webSimRealNow !== undefined ? window.__webSimRealNow() : Date.now()
}

/** The clock plugin's state, or the real clock when it isn't loaded. */
export function clockState(): ClockState {
  const state = getHost().plugins.get('clock') as Partial<ClockState> | undefined
  return state === undefined ? REAL_CLOCK : { ...REAL_CLOCK, ...state }
}

/** What a clock reads at a real time. */
export function clockTime(state: ClockState, real: number = realNow()): number {
  const rate = Number.isFinite(state.rate) && state.rate > 0 ? state.rate : 1
  return state.frozen ? state.anchorPhone : state.anchorPhone + (real - state.anchorReal) * rate
}

/** The phone's time now, in ms since the epoch. */
export function phoneNow(): number {
  return Math.floor(clockTime(clockState()))
}

/** How many real milliseconds until the phone's clock reads `time`: 0 if it has, null if it never will (frozen). */
export function realDelayUntil(time: number, state: ClockState = clockState()): number | null {
  const left = time - clockTime(state)
  if (left <= 0) {
    return 0
  }
  return state.frozen ? null : left / (Number.isFinite(state.rate) && state.rate > 0 ? state.rate : 1)
}

const browserZone = () => new Intl.DateTimeFormat().resolvedOptions().timeZone

/** The phone's time zone, from the locale plugin when it is loaded; else the computer's. */
export function phoneTimeZone(): string {
  const zone = getHost().plugins.get('locale')?.timeZone
  if (typeof zone === 'string') {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: zone })
      return zone
    } catch {
      // An unknown zone: the app's Date falls back to UTC for it too.
      return 'UTC'
    }
  }
  return browserZone()
}

/** The phone's first language, from the locale plugin when it is loaded. */
export function phoneLanguage(): string {
  const languages = getHost().plugins.get('locale')?.languages
  return Array.isArray(languages) && typeof languages[0] === 'string' ? languages[0] : navigator.language
}

/** Whether the phone shows a 24-hour clock: the locale plugin's setting, or its region's convention. */
export function phoneUses24HourClock(): boolean {
  const locale = getHost().plugins.get('locale')
  if (locale?.clock === '24' || locale?.clock === '12') {
    return locale.clock === '24'
  }
  try {
    const language = new Intl.Locale(phoneLanguage()).language
    const tag = typeof locale?.region === 'string' ? `${language}-${locale.region}` : phoneLanguage()
    const hourCycle = new Intl.DateTimeFormat(tag, { hour: 'numeric', timeZone: 'UTC' }).resolvedOptions().hourCycle
    return hourCycle === 'h23' || hourCycle === 'h24'
  } catch {
    return false
  }
}

/**
 * The time as the status bar shows it, without AM/PM as both iOS and Android show it: `9:41` on a 12-hour clock,
 * `09:41` and `21:41` on a 24-hour one.
 */
export function statusBarTime(time: number, timeZone: string, hour24: boolean): string {
  const wall = new Date(toWallTime(timeZone, time))
  const hours = wall.getUTCHours()
  const minutes = String(wall.getUTCMinutes()).padStart(2, '0')
  return hour24 ? `${String(hours).padStart(2, '0')}:${minutes}` : `${hours % 12 === 0 ? 12 : hours % 12}:${minutes}`
}

/** An instant's wall-clock time in a zone as a `datetime-local` value: `2026-12-25T08:00`. */
export function wallTimeInput(time: number, timeZone: string): string {
  return new Date(toWallTime(timeZone, time)).toISOString().slice(0, 16)
}
