import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-clipboard', [
  {
    versions: '>=58 <59',
    note: "the browser's clipboard, with the change listener (which throws on the web build) and iOS's URL methods",
    files: { 'build/ExpoClipboard.web.js': './ExpoClipboard.ts' },
  },
])
