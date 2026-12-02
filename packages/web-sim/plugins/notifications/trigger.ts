import { fromWallTime, getHost, toWallTime } from 'web-sim/runtime'
import type { Json } from './state.ts'

/** What `scheduleNotificationAsync` puts in a date component the trigger leaves out. */
const PLACEHOLDER = -9999

/** The phone's time zone, from the locale plugin when it is loaded; else the computer's. */
export function phoneTimeZone(): string {
  const zone = getHost().plugins.get('locale')?.timeZone
  return typeof zone === 'string' ? zone : new Intl.DateTimeFormat().resolvedOptions().timeZone
}

export function repeats(trigger: Json): boolean {
  switch (trigger.type) {
    case 'timeInterval':
    case 'calendar':
      return trigger.repeats === true
    case 'daily':
    case 'weekly':
    case 'monthly':
    case 'yearly':
      return true
    default:
      return false
  }
}

function component(trigger: Json, key: string): number | undefined {
  const value = trigger[key]
  return typeof value === 'number' && value !== PLACEHOLDER ? value : undefined
}

/**
 * When a parsed trigger next fires after `after`, or null when it never will. Calendar-like triggers are matched
 * minute by minute over the next year and a bit, in the phone's time zone.
 */
export function nextDate(trigger: Json, after: number, timeZone: string = phoneTimeZone()): number | null {
  const match = (want: Components, second?: number) => matchMinute(after, want, timeZone, second)
  switch (trigger.type) {
    case 'timeInterval':
      return after + (trigger.seconds as number) * 1000
    case 'date': {
      const at = trigger.timestamp as number
      return at > after ? at : null
    }
    case 'daily':
      return match({ hour: component(trigger, 'hour'), minute: component(trigger, 'minute') })
    case 'weekly':
      return match({
        weekday: component(trigger, 'weekday'),
        hour: component(trigger, 'hour'),
        minute: component(trigger, 'minute'),
      })
    case 'monthly':
      return match({ day: component(trigger, 'day'), hour: component(trigger, 'hour'), minute: component(trigger, 'minute') })
    case 'yearly': {
      // 0-based, as JavaScript's Date counts months.
      const month = component(trigger, 'month')
      return match({
        month: month === undefined ? undefined : month + 1,
        day: component(trigger, 'day'),
        hour: component(trigger, 'hour'),
        minute: component(trigger, 'minute'),
      })
    }
    case 'calendar':
      return match(
        {
          year: component(trigger, 'year'),
          month: component(trigger, 'month'),
          day: component(trigger, 'day'),
          weekday: component(trigger, 'weekday'),
          hour: component(trigger, 'hour'),
          minute: component(trigger, 'minute'),
        },
        component(trigger, 'second') ?? 0,
      )
    default:
      return null
  }
}

/** Month 1-12, weekday 1-7 from Sunday, as iOS's date components count them. */
type Components = { year?: number; month?: number; day?: number; weekday?: number; hour?: number; minute?: number }

function matchMinute(after: number, want: Components, timeZone: string, second = 0): number | null {
  // Walked in the zone's wall-clock time, read with the UTC methods.
  const start = toWallTime(timeZone, after)
  const date = new Date(start)
  date.setUTCSeconds(second, 0)
  if (date.getTime() <= start) {
    date.setUTCMinutes(date.getUTCMinutes() + 1)
  }
  for (let step = 0; step < 60 * 24 * 400; step++) {
    if (
      (want.year === undefined || date.getUTCFullYear() === want.year) &&
      (want.month === undefined || date.getUTCMonth() + 1 === want.month) &&
      (want.day === undefined || date.getUTCDate() === want.day) &&
      (want.weekday === undefined || date.getUTCDay() + 1 === want.weekday) &&
      (want.hour === undefined || date.getUTCHours() === want.hour) &&
      (want.minute === undefined || date.getUTCMinutes() === want.minute)
    ) {
      const at = fromWallTime(timeZone, date.getTime())
      if (at > after) {
        return at
      }
    }
    date.setUTCMinutes(date.getUTCMinutes() + 1)
  }
  return null
}
