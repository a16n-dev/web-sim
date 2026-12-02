import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-sms', [
  {
    versions: '>=58 <59',
    note: 'a prefilled message compose sheet in the platform style',
    files: { 'build/ExpoSMS.js': './ExpoSMS.ts' },
  },
])
