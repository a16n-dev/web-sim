import type { LocaleState } from './state.ts'

/**
 * `getLocales()` and `getCalendars()` as a phone with the locale panel's settings answers, every field filled in.
 * The region is the phone's one region, shared by all of its languages. Shared by the override and the panel.
 */

const EURO = 'AD AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MC ME MT NL PT SI SK SM VA XK'.split(' ')

const CURRENCIES: Record<string, string> = {
  ...Object.fromEntries(EURO.map((region) => [region, 'EUR'])),
  AE: 'AED', AR: 'ARS', AU: 'AUD', BD: 'BDT', BG: 'BGN', BR: 'BRL', CA: 'CAD', CH: 'CHF', CL: 'CLP', CN: 'CNY',
  CO: 'COP', CZ: 'CZK', DK: 'DKK', EG: 'EGP', GB: 'GBP', HK: 'HKD', HU: 'HUF', ID: 'IDR', IL: 'ILS', IN: 'INR',
  IS: 'ISK', JP: 'JPY', KE: 'KES', KR: 'KRW', LI: 'CHF', MA: 'MAD', MX: 'MXN', MY: 'MYR', NG: 'NGN', NO: 'NOK',
  NZ: 'NZD', PE: 'PEN', PH: 'PHP', PK: 'PKR', PL: 'PLN', QA: 'QAR', RO: 'RON', RS: 'RSD', RU: 'RUB', SA: 'SAR',
  SE: 'SEK', SG: 'SGD', TH: 'THB', TR: 'TRY', TW: 'TWD', UA: 'UAH', US: 'USD', VN: 'VND', ZA: 'ZAR',
  PR: 'USD', EC: 'USD', SV: 'USD', PA: 'USD', LR: 'LRD', MM: 'MMK', BY: 'BYN', KZ: 'KZT', GE: 'GEL', AM: 'AMD',
  AZ: 'AZN', JO: 'JOD', KW: 'KWD', BH: 'BHD', OM: 'OMR', LK: 'LKR', NP: 'NPR', GH: 'GHS', TZ: 'TZS', UG: 'UGX',
  ET: 'ETB', DZ: 'DZD', TN: 'TND', UY: 'UYU', PY: 'PYG', BO: 'BOB', VE: 'VES', CR: 'CRC', GT: 'GTQ', DO: 'DOP',
  JM: 'JMD', TT: 'TTD', IR: 'IRR', IQ: 'IQD', LB: 'LBP', KH: 'KHR', LA: 'LAK', MN: 'MNT', FJ: 'FJD',
}

const FAHRENHEIT = 'AG BS BZ FM KN KY LR MH MS PW TC US VG'.split(' ')

const RTL = 'ar arc ckb dv fa ha he khw ks ps sd ur yi'.split(' ')

/** The regions the panel offers: those with a known currency. */
export const REGIONS = Object.keys(CURRENCIES).sort()

export function intlLocale(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag)
  } catch {
    return null
  }
}

function currencySymbol(tag: string, currency: string | null): string | null {
  if (currency === null) {
    return null
  }
  try {
    const parts = new Intl.NumberFormat(tag, { style: 'currency', currency }).formatToParts(1)
    return parts.find((part) => part.type === 'currency')?.value ?? currency
  } catch {
    return currency
  }
}

function separators(tag: string): { decimal: string | null; group: string | null } {
  try {
    const parts = new Intl.NumberFormat(tag, { useGrouping: 'always' } as Intl.NumberFormatOptions).formatToParts(1234567.5)
    return {
      decimal: parts.find((part) => part.type === 'decimal')?.value ?? null,
      group: parts.find((part) => part.type === 'group')?.value ?? null,
    }
  } catch {
    return { decimal: '.', group: ',' }
  }
}

type LocaleInfo = Intl.Locale & { getTextInfo?: () => { direction: string }; textInfo?: { direction: string } }
type WeekLocale = Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }

/** The tag the phone formats with: its first language, in its region when the language names none. */
export function formattingTag(state: LocaleState): string {
  const tag = state.languages[0] ?? 'en'
  const locale = intlLocale(tag)
  return locale?.region ? tag : `${tag}-${state.region}`
}

export function regionMeasurementSystem(region: string): 'metric' | 'us' | 'uk' {
  return region === 'US' || region === 'LR' || region === 'MM' ? 'us' : region === 'GB' ? 'uk' : 'metric'
}

export function regionTemperatureUnit(region: string): 'celsius' | 'fahrenheit' {
  return FAHRENHEIT.includes(region) ? 'fahrenheit' : 'celsius'
}

/** Whether the region's convention is a 24-hour clock. */
export function regionUses24hourClock(state: LocaleState): boolean {
  const language = intlLocale(state.languages[0] ?? 'en')?.language ?? 'en'
  const hourCycle = new Intl.DateTimeFormat(`${language}-${state.region}`, { hour: 'numeric', timeZone: 'UTC' }).resolvedOptions().hourCycle
  return hourCycle === 'h23' || hourCycle === 'h24'
}

export function uses24hourClock(state: LocaleState): boolean {
  return state.clock === 'auto' ? regionUses24hourClock(state) : state.clock === '24'
}

/** The region's first day of the week, 1 for Sunday. */
export function regionFirstWeekday(state: LocaleState): number {
  const language = intlLocale(state.languages[0] ?? 'en')?.language ?? 'en'
  const locale = intlLocale(`${language}-${state.region}`) as WeekLocale | null
  // Intl counts Monday as 1 and Sunday as 7.
  const firstDay = locale?.getWeekInfo?.().firstDay ?? locale?.weekInfo?.firstDay ?? 7
  return (firstDay % 7) + 1
}

export function getLocales(state: LocaleState) {
  const region = state.region
  const currency = CURRENCIES[region] ?? null
  const measurementSystem = state.measurementSystem === 'auto' ? regionMeasurementSystem(region) : state.measurementSystem
  const temperatureUnit = state.temperatureUnit === 'auto' ? regionTemperatureUnit(region) : state.temperatureUnit
  const tags = state.languages.length > 0 ? state.languages : ['en']
  return tags.map((tag) => {
    const locale = intlLocale(tag) as LocaleInfo | null
    const languageCode = locale?.language ?? tag.split('-')[0]
    const languageRegion = locale?.region ?? region
    const languageTag = locale?.region ? tag : `${tag}-${region}`
    const languageCurrency = CURRENCIES[languageRegion] ?? null
    const direction = locale?.getTextInfo?.().direction ?? locale?.textInfo?.direction ?? (RTL.includes(languageCode) ? 'rtl' : 'ltr')
    // Numbers are written the region's way in the language.
    const { decimal, group } = separators(`${languageCode}-${region}`)
    return {
      languageTag,
      languageCode,
      languageScriptCode: locale?.script ?? null,
      regionCode: region,
      languageRegionCode: languageRegion,
      currencyCode: currency,
      currencySymbol: currencySymbol(languageTag, currency),
      languageCurrencyCode: languageCurrency,
      languageCurrencySymbol: currencySymbol(languageTag, languageCurrency),
      decimalSeparator: decimal,
      digitGroupingSeparator: group,
      textDirection: direction === 'rtl' ? 'rtl' : 'ltr',
      measurementSystem,
      temperatureUnit,
    }
  })
}

export function getCalendars(state: LocaleState) {
  return [
    {
      calendar: 'gregory',
      timeZone: state.timeZone,
      uses24hourClock: uses24hourClock(state),
      firstWeekday: state.firstWeekday > 0 ? state.firstWeekday : regionFirstWeekday(state),
    },
  ]
}
