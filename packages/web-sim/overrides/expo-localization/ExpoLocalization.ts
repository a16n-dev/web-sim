/**
 * `getLocales()` and `getCalendars()` as a phone set to the browser's languages answers: every field filled in, where
 * the package's own web build leaves the region's currency, measurement system and more null. The phone's region is
 * the first region among the languages, as a phone has one region for all of its languages.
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

function languageTags(): string[] {
  const languages = navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : []
  return languages.length > 0 ? [...languages] : [Intl.DateTimeFormat().resolvedOptions().locale || 'en-US']
}

function intlLocale(tag: string): Intl.Locale | null {
  try {
    return new Intl.Locale(tag)
  } catch {
    return null
  }
}

function deviceRegion(tags: string[]): string {
  for (const tag of tags) {
    const region = intlLocale(tag)?.region
    if (region) {
      return region
    }
  }
  return intlLocale(Intl.DateTimeFormat().resolvedOptions().locale)?.region ?? intlLocale(tags[0])?.maximize().region ?? 'US'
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

function getLocales() {
  const tags = languageTags()
  const region = deviceRegion(tags)
  const currency = CURRENCIES[region] ?? null
  return tags.map((tag) => {
    const locale = intlLocale(tag) as LocaleInfo | null
    const languageCode = locale?.language ?? tag.split('-')[0]
    const languageRegion = locale?.region ?? region
    const languageTag = locale?.region ? tag : `${tag}-${region}`
    const languageCurrency = CURRENCIES[languageRegion] ?? null
    const direction = locale?.getTextInfo?.().direction ?? locale?.textInfo?.direction ?? (RTL.includes(languageCode) ? 'rtl' : 'ltr')
    const { decimal, group } = separators(languageTag)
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
      measurementSystem: region === 'US' || region === 'LR' || region === 'MM' ? 'us' : region === 'GB' ? 'uk' : 'metric',
      temperatureUnit: FAHRENHEIT.includes(region) ? 'fahrenheit' : 'celsius',
    }
  })
}

type WeekLocale = Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } }

function getCalendars() {
  const tags = languageTags()
  const tag = getLocales()[0]?.languageTag ?? tags[0]
  const options = Intl.DateTimeFormat(tag).resolvedOptions()
  const hourCycle = Intl.DateTimeFormat(tag, { hour: 'numeric' }).resolvedOptions().hourCycle
  const locale = intlLocale(tag) as WeekLocale | null
  // Intl counts Monday as 1 and Sunday as 7; expo-localization's `Weekday` counts Sunday as 1.
  const firstDay = locale?.getWeekInfo?.().firstDay ?? locale?.weekInfo?.firstDay
  return [
    {
      calendar: options.calendar === 'gregory' ? 'gregory' : (options.calendar ?? 'gregory'),
      timeZone: options.timeZone ?? null,
      uses24hourClock: hourCycle === 'h23' || hourCycle === 'h24',
      firstWeekday: firstDay === undefined ? null : (firstDay % 7) + 1,
    },
  ]
}

type Subscription = { remove: () => void }

export function addLocaleListener(listener: () => void): Subscription {
  window.addEventListener('languagechange', listener)
  return { remove: () => window.removeEventListener('languagechange', listener) }
}

export function addCalendarListener(listener: () => void): Subscription {
  return addLocaleListener(listener)
}

/** @deprecated use `subscription.remove()` instead. */
export function removeSubscription(subscription: Subscription): void {
  subscription.remove()
}

export default { getLocales, getCalendars }
