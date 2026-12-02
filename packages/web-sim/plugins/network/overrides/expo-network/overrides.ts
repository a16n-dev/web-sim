import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-network', [
  {
    versions: '>=58 <59',
    note: 'reports the network panel; its changes reach the listeners',
    files: { 'build/ExpoNetwork.web.js': './ExpoNetwork.ts' },
  },
])
