import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-keep-awake', [
  {
    versions: '>=58 <59',
    note: "keep-awake tags held in the keep-awake panel, which hold off its auto-lock; never the browser's Wake Lock",
    files: { 'build/ExpoKeepAwake.web.js': './ExpoKeepAwake.ts' },
  },
])
