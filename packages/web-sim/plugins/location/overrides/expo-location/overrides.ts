import { defineOverrides } from '../../../../src/node/overrides/define.ts'
import { simulatedPlatform } from '../../../../src/node/overrides/platformPatch.ts'

export default defineOverrides('expo-location', [
  {
    versions: '>=58 <59',
    note: "the platform simulator's position (Apple Park, Google HQ), geocoding from a small table, location permissions",
    files: { 'build/ExpoLocation.web.js': './ExpoLocation.ts' },
    patch: [simulatedPlatform('build/Location.js')],
  },
])
