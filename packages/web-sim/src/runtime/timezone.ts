/**
 * Wall-clock time in a named time zone, without the browser's own zone: for the phone's time zone, which the locale
 * plugin sets, where it differs from the computer's.
 */

const formatters = new Map<string, Intl.DateTimeFormat>()
const offsets = new Map<string, number>()
/** Zones change their offset on the quarter hour at the finest, so an offset holds for its quarter hour. */
const QUARTER_HOUR = 15 * 60 * 1000

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone)
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      era: 'short',
    })
    formatters.set(timeZone, format)
  }
  return format
}

/** The zone's offset from UTC at an instant, in milliseconds east of Greenwich. */
export function zoneOffset(timeZone: string, time: number): number {
  if (!Number.isFinite(time)) {
    return 0
  }
  const key = `${timeZone}\0${Math.floor(time / QUARTER_HOUR)}`
  const cached = offsets.get(key)
  if (cached !== undefined) {
    return cached
  }
  const parts: Record<string, string> = {}
  for (const part of formatter(timeZone).formatToParts(time)) {
    parts[part.type] = part.value
  }
  const year = parts.era === 'BC' || parts.era === 'B' ? 1 - Number(parts.year) : Number(parts.year)
  const wall = Date.UTC(year, Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second))
  const offset = Math.round((wall - (time - (((time % 1000) + 1000) % 1000))) / 60000) * 60000
  if (offsets.size > 5000) {
    offsets.clear()
  }
  offsets.set(key, offset)
  return offset
}

/** An instant's wall-clock time in the zone, as a timestamp to read with the `getUTC*` methods. */
export function toWallTime(timeZone: string, time: number): number {
  return time + zoneOffset(timeZone, time)
}

/**
 * The instant at which the zone's clocks show a wall-clock time (read as UTC). A time skipped by a change to summer
 * time moves forward past the gap; one that happens twice is the first.
 */
export function fromWallTime(timeZone: string, wall: number): number {
  const first = wall - zoneOffset(timeZone, wall)
  const second = wall - zoneOffset(timeZone, first)
  if (first === second) {
    return first
  }
  const third = wall - zoneOffset(timeZone, second)
  return Math.min(second, third)
}

/** Whether the browser knows the zone. */
export function isTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}
