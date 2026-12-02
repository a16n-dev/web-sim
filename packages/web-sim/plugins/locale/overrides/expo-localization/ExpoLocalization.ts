import { plugin } from 'web-sim/runtime'
import { getCalendars, getLocales } from '../../locale.ts'
import { INITIAL_LOCALE, type LocaleState } from '../../state.ts'

/**
 * `getLocales()` and `getCalendars()` from the locale panel. A change in the panel reaches `useLocales` and
 * `useCalendars` through the listeners.
 */
const locale = () => plugin<LocaleState>('locale', INITIAL_LOCALE)

type Subscription = { remove: () => void }

const LOCALE_KEYS = ['languages', 'region', 'measurementSystem', 'temperatureUnit'] as const
const CALENDAR_KEYS = ['languages', 'region', 'timeZone', 'clock', 'firstWeekday'] as const

function listen(keys: readonly (keyof LocaleState)[], listener: () => void): Subscription {
  const remove = locale().watch((next, previous) => {
    if (keys.some((key) => JSON.stringify(next[key]) !== JSON.stringify(previous[key]))) {
      listener()
    }
  })
  return { remove }
}

export function addLocaleListener(listener: () => void): Subscription {
  return listen(LOCALE_KEYS, listener)
}

export function addCalendarListener(listener: () => void): Subscription {
  return listen(CALENDAR_KEYS, listener)
}

/** @deprecated use `subscription.remove()` instead. */
export function removeSubscription(subscription: Subscription): void {
  subscription.remove()
}

export default {
  getLocales: () => getLocales(locale().get()),
  getCalendars: () => getCalendars(locale().get()),
}
