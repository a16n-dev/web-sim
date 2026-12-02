import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-network', [
  {
    versions: '>=58 <59',
    note: 'on Wi-Fi with a LAN address; offline when the browser is',
    files: { 'build/ExpoNetwork.web.js': './ExpoNetwork.ts' },
  },
])
