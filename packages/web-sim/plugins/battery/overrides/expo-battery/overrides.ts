import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-battery', [
  {
    versions: '>=58 <59',
    note: 'reports the battery panel; its changes reach the listeners',
    files: { 'build/ExpoBattery.web.js': './ExpoBattery.ts' },
  },
])
