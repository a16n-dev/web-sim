import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-localization', [
  {
    versions: '>=58 <59',
    note: 'locales from the browser’s languages, with the region, currency, units and clock a phone fills in',
    files: { 'build/ExpoLocalization.js': './ExpoLocalization.ts' },
  },
])
