import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-localization', [
  {
    versions: '>=58 <59',
    note: 'locales and calendars from the locale panel, every field filled in; its changes reach useLocales and useCalendars',
    files: { 'build/ExpoLocalization.js': './ExpoLocalization.ts' },
  },
])
