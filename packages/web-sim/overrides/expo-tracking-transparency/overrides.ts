import { defineOverrides } from '../../src/node/overrides/define.ts'
import { simulatedPlatform } from '../../src/node/overrides/platformPatch.ts'

export default defineOverrides('expo-tracking-transparency', [
  {
    versions: '>=58 <59',
    note: "iOS's App Tracking Transparency prompt; Android grants tracking without one",
    files: { 'build/ExpoTrackingTransparency.js': './ExpoTrackingTransparency.ts' },
    patch: [simulatedPlatform('build/TrackingTransparency.js')],
  },
])
