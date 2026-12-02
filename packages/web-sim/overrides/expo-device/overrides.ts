import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-device', [
  {
    versions: '>=58 <59',
    note: 'reports the simulated phone: model, OS and build, memory, CPU',
    files: { 'build/ExpoDevice.web.js': './ExpoDevice.ts' },
  },
])
