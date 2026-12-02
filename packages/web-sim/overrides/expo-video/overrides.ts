import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-video', [
  {
    versions: '>=58 <59',
    note: 'the module functions its web build leaves out (Picture in Picture support, the video cache), which throw',
    files: { 'build/ExpoVideo.web.js': './ExpoVideo.ts' },
  },
])
