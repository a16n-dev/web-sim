import { useEffect, useReducer } from 'react'
import { clockState, phoneTimeZone, phoneUses24HourClock, realDelayUntil, phoneNow, statusBarTime } from '../../runtime/index.ts'
import type { PluginStore } from './plugins.ts'

const MINUTE = 60_000
/** The status bar redraws at most this often, however fast the clock runs. */
const FASTEST = 16

/**
 * The status bar's time: the phone's clock (the clock plugin), in its time zone and 12- or 24-hour clock (the locale
 * plugin). It redraws when the phone's minute changes, which comes sooner the faster the clock runs, and at once when
 * either plugin's state changes.
 */
export function useStatusTime(store: PluginStore): string {
  const [count, redraw] = useReducer((value: number) => value + 1, 0)
  useEffect(() => {
    const removals = [store.subscribe('clock', redraw), store.subscribe('locale', redraw)]
    return () => removals.forEach((remove) => remove())
  }, [store])
  useEffect(() => {
    const now = phoneNow()
    const delay = realDelayUntil(now - (((now % MINUTE) + MINUTE) % MINUTE) + MINUTE, clockState())
    if (delay === null) {
      return
    }
    // Capped at a minute, so a computer that slept catches up.
    const timer = setTimeout(redraw, Math.min(Math.max(delay, FASTEST), MINUTE))
    return () => clearTimeout(timer)
  }, [count])
  return statusBarTime(phoneNow(), phoneTimeZone(), phoneUses24HourClock())
}
