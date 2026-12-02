import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-haptics', [
  { versions: '>=12 <59', replace: './Haptics.ts', note: 'haptics shown as a buzz of the device' },
])
