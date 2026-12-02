/**
 * The phone's language and region settings, set in the panel. `expo-localization` reports them, and the app's
 * window formats dates and numbers with them.
 */
export type LocaleState = {
  /** Preferred languages, most preferred first: BCP 47 tags such as `en-US` or `fr`. */
  languages: string[]
  /** ISO 3166 region code. */
  region: string
  /** IANA time zone. */
  timeZone: string
  /** 'auto' follows the region. */
  clock: 'auto' | '12' | '24'
  measurementSystem: 'auto' | 'metric' | 'us' | 'uk'
  temperatureUnit: 'auto' | 'celsius' | 'fahrenheit'
  /** 1 is Sunday, as expo-localization counts; 0 follows the region. */
  firstWeekday: number
}

export const INITIAL_LOCALE: LocaleState = {
  languages: ['en-US'],
  region: 'US',
  timeZone: 'America/Los_Angeles',
  clock: 'auto',
  measurementSystem: 'auto',
  temperatureUnit: 'auto',
  firstWeekday: 0,
}

/** The languages the panel offers. */
export const COMMON_LANGUAGES = [
  'en-US', 'en-GB', 'en-AU', 'en-CA', 'en-IN', 'en-NZ', 'fr-FR', 'fr-CA', 'de-DE', 'de-CH', 'es-ES', 'es-MX', 'es-US',
  'it-IT', 'pt-BR', 'pt-PT', 'nl-NL', 'sv-SE', 'da-DK', 'nb-NO', 'fi-FI', 'pl-PL', 'cs-CZ', 'hu-HU', 'ro-RO', 'el-GR',
  'ru-RU', 'uk-UA', 'tr-TR', 'ar-SA', 'he-IL', 'hi-IN', 'th-TH', 'vi-VN', 'id-ID', 'ms-MY', 'ja-JP', 'ko-KR', 'zh-CN',
  'zh-TW', 'zh-HK',
]
