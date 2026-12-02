import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-system-ui', [
  {
    versions: '>=58 <59',
    note: "the root view's background colour behind the app, read back in hex",
    files: { 'build/ExpoSystemUI.web.js': './ExpoSystemUI.ts' },
  },
])
