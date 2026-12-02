import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-haptics', [
  { versions: '>=12 <59', replace: './Haptics.ts', note: 'haptics recorded in the event log, one entry per call' },
])
