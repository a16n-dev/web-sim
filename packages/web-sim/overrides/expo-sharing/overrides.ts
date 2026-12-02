import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-sharing', [
  {
    versions: '>=58 <59',
    note: 'the iOS share sheet or the Android sharesheet, with generic targets; no incoming shares',
    files: { 'build/SharingNativeModule.web.js': './SharingNativeModule.ts' },
  },
])
