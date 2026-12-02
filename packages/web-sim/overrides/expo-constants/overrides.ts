import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-constants', [
  {
    versions: '>=58 <59',
    note: 'app.json as expoConfig; the phone’s status bar, platform block and name',
    files: { 'build/ExponentConstants.web.js': './ExponentConstants.ts' },
  },
])
