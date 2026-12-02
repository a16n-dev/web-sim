import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-store-review', [
  {
    versions: '>=58 <59',
    note: "the App Store rating prompt or Google Play's in-app review sheet",
    files: { 'build/ExpoStoreReview.js': './ExpoStoreReview.ts' },
  },
])
