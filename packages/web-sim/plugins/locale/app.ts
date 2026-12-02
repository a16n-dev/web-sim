import { fromWallTime, isTimeZone, plugin, toWallTime, zoneOffset } from 'web-sim/runtime'
import { formattingTag } from './locale.ts'
import { INITIAL_LOCALE, type LocaleState } from './state.ts'

/**
 * The app's window keeps the phone's time and language, not the computer's:
 *
 * - `Intl`'s formatters, and `toLocaleString` and its kin on dates, numbers and strings, default to the panel's first
 *   language in its region (with its 12- or 24-hour clock when set), and dates to its time zone.
 * - `Date`'s local-time methods (`getHours`, `setDate`, `getTimezoneOffset`, `toString`, ...), its constructor from
 *   parts or from a string without an offset, and `Date.parse` work in the panel's time zone.
 *
 * Each call reads the panel, so a change applies at once. Where the panel's zone is the computer's, `Date` is left
 * to the browser.
 */
const locale = plugin<LocaleState>('locale', INITIAL_LOCALE)

const OriginalDate = Date
const proto = OriginalDate.prototype
const originalOffset = proto.getTimezoneOffset
const originalParse = OriginalDate.parse
const browserZone = new Intl.DateTimeFormat().resolvedOptions().timeZone

function safeTag(tag: string): string {
  try {
    return Intl.getCanonicalLocales(tag)[0] ?? 'en-US'
  } catch {
    return 'en-US'
  }
}

function defaultLocale(): string {
  const state = locale.get()
  const tag = safeTag(formattingTag(state))
  return state.clock === 'auto' || tag.includes('-u-') ? tag : `${tag}-u-hc-${state.clock === '24' ? 'h23' : 'h12'}`
}

function zone(): string {
  const { timeZone } = locale.get()
  return isTimeZone(timeZone) ? timeZone : 'UTC'
}

const withLocale = (locales: unknown) => (locales === undefined || (Array.isArray(locales) && locales.length === 0) ? defaultLocale() : locales)

const withZone = (options: unknown) => {
  const given = (options ?? {}) as Intl.DateTimeFormatOptions
  return given.timeZone === undefined ? { ...given, timeZone: zone() } : given
}

// ---------------------------------------------------------------------------------------------------------------
// Intl and toLocaleString

type Constructor = new (...args: any[]) => object

function defaultingConstructor<T extends Constructor>(original: T, options: (value: unknown) => unknown = (value) => value): T {
  const args = ([locales, given, ...rest]: unknown[]) => [withLocale(locales), options(given), ...rest]
  return new Proxy(original, {
    construct: (target, list, newTarget) => Reflect.construct(target, args(list), newTarget),
    // Intl's constructors also work called as functions.
    apply: (target, _this, list) => Reflect.construct(target, args(list)),
  })
}

const intl = Intl as unknown as Record<string, Constructor>
intl.DateTimeFormat = defaultingConstructor(Intl.DateTimeFormat, withZone)
for (const name of ['NumberFormat', 'Collator', 'PluralRules', 'RelativeTimeFormat', 'ListFormat', 'Segmenter', 'DisplayNames']) {
  if (intl[name] !== undefined) {
    intl[name] = defaultingConstructor(intl[name])
  }
}

type Method = (this: unknown, ...args: any[]) => any

function patch(target: object, name: string, wrap: (original: Method) => Method) {
  const original = (target as Record<string, Method>)[name]
  Object.defineProperty(target, name, { value: wrap(original), writable: true, configurable: true, enumerable: false })
}

for (const name of ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString']) {
  patch(proto, name, (original) =>
    function (this: unknown, locales?: unknown, options?: unknown) {
      return original.call(this, withLocale(locales), withZone(options))
    },
  )
}
patch(Number.prototype, 'toLocaleString', (original) =>
  function (this: unknown, locales?: unknown, options?: unknown) {
    return original.call(this, withLocale(locales), options)
  },
)
patch(BigInt.prototype, 'toLocaleString', (original) =>
  function (this: unknown, locales?: unknown, options?: unknown) {
    return original.call(this, withLocale(locales), options)
  },
)
patch(String.prototype, 'localeCompare', (original) =>
  function (this: unknown, that: string, locales?: unknown, options?: unknown) {
    return original.call(this, that, withLocale(locales), options)
  },
)
for (const name of ['toLocaleUpperCase', 'toLocaleLowerCase']) {
  patch(String.prototype, name, (original) =>
    function (this: unknown, locales?: unknown) {
      return original.call(this, withLocale(locales))
    },
  )
}

// ---------------------------------------------------------------------------------------------------------------
// Date in the phone's time zone

/** Whether the phone's zone is the computer's, so the browser's own local time is right. */
const native = () => zone() === browserZone

const time = (date: unknown) => proto.getTime.call(date as Date)

/** The wall-clock time in the phone's zone, as a Date to read with `getUTC*`. */
const wall = (date: unknown) => new OriginalDate(toWallTime(zone(), time(date)))

const PARTS = ['FullYear', 'Month', 'Date', 'Day', 'Hours', 'Minutes', 'Seconds', 'Milliseconds'] as const
const methods = proto as unknown as Record<string, Method>

for (const part of PARTS) {
  const universal = methods[`getUTC${part}`]
  patch(proto, `get${part}`, (original) =>
    function (this: unknown) {
      return native() ? original.call(this) : universal.call(wall(this))
    },
  )
  if (part === 'Day') {
    continue
  }
  const setUniversal = methods[`setUTC${part}`]
  patch(proto, `set${part}`, (original) =>
    function (this: unknown, ...args: unknown[]) {
      if (native()) {
        return original.apply(this, args)
      }
      const current = time(this)
      // setFullYear starts an invalid date from the epoch's wall time.
      const local = new OriginalDate(Number.isNaN(current) ? (part === 'FullYear' ? 0 : NaN) : toWallTime(zone(), current))
      setUniversal.apply(local, args)
      return proto.setTime.call(this as Date, fromWallTime(zone(), local.getTime()))
    },
  )
}

patch(proto, 'getTimezoneOffset', (original) =>
  function (this: unknown) {
    const current = time(this)
    return native() || Number.isNaN(current) ? original.call(this) : -zoneOffset(zone(), current) / 60000
  },
)

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad = (value: number, length = 2) => String(Math.abs(value)).padStart(length, '0')

function dateString(date: unknown): string {
  const local = wall(date)
  const year = local.getUTCFullYear()
  return `${DAYS[local.getUTCDay()]} ${MONTHS[local.getUTCMonth()]} ${pad(local.getUTCDate())} ${year < 0 ? '-' : ''}${pad(year, 4)}`
}

function zoneName(at: number): string {
  try {
    return (
      new Intl.DateTimeFormat('en-US', { timeZone: zone(), timeZoneName: 'long' }).formatToParts(at).find((part) => part.type === 'timeZoneName')?.value ??
      zone()
    )
  } catch {
    return zone()
  }
}

function timeString(date: unknown): string {
  const local = wall(date)
  const offset = zoneOffset(zone(), time(date)) / 60000
  const sign = offset < 0 ? '-' : '+'
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())} GMT${sign}${pad(Math.floor(Math.abs(offset) / 60))}${pad(Math.abs(offset) % 60)} (${zoneName(time(date))})`
}

patch(proto, 'toString', (original) =>
  function (this: unknown) {
    return native() || Number.isNaN(time(this)) ? original.call(this) : `${dateString(this)} ${timeString(this)}`
  },
)
patch(proto, 'toDateString', (original) =>
  function (this: unknown) {
    return native() || Number.isNaN(time(this)) ? original.call(this) : dateString(this)
  },
)
patch(proto, 'toTimeString', (original) =>
  function (this: unknown) {
    return native() || Number.isNaN(time(this)) ? original.call(this) : timeString(this)
  },
)

/** ISO dates without a time are UTC; other strings without an offset or zone name are local time. */
const DATE_ONLY = /^\s*[+-]?\d{4,6}(-\d{2}(-\d{2})?)?\s*$/
const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2}|\b(GMT|UTC|UT|[ECMP][SD]T)\b.*)\s*(\([^)]*\))?\s*$/i

function parse(text: string): number {
  const parsed = originalParse(text)
  if (native() || Number.isNaN(parsed) || DATE_ONLY.test(text) || HAS_ZONE.test(text)) {
    return parsed
  }
  // The browser read it in the computer's zone: the same wall-clock time, in the phone's.
  const browserWall = parsed - originalOffset.call(new OriginalDate(parsed)) * 60000
  return fromWallTime(zone(), browserWall)
}

OriginalDate.parse = parse

const PhoneDate: DateConstructor = new Proxy(OriginalDate, {
  construct(target, args, newTarget) {
    if (!native()) {
      if (args.length >= 2) {
        const [year, month, ...rest] = args.map(Number) as [number, number, ...number[]]
        args = [fromWallTime(zone(), OriginalDate.UTC(year, month, ...rest))]
      } else if (args.length === 1 && typeof args[0] === 'string') {
        args = [parse(args[0])]
      }
    }
    return Reflect.construct(target, args, newTarget) as Date
  },
  // `Date()` called as a function: the time now, as a string.
  apply: () => proto.toString.call(new OriginalDate()),
})

window.Date = PhoneDate
Object.defineProperty(proto, 'constructor', { value: PhoneDate, writable: true, configurable: true, enumerable: false })
