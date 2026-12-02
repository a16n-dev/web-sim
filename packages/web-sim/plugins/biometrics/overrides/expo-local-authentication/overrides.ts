import { defineOverrides } from '../../../../src/node/overrides/define.ts'
import { simulatedPlatform } from '../../../../src/node/overrides/platformPatch.ts'

export default defineOverrides('expo-local-authentication', [
  {
    versions: '>=58 <59',
    note: 'the biometrics panel: its sensor, enrolment and next scan; Face ID asks its permission first',
    files: { 'build/ExpoLocalAuthentication.web.js': './ExpoLocalAuthentication.ts' },
    patch: [simulatedPlatform('build/LocalAuthentication.types.js')],
  },
])
