import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-status-bar', [
  { versions: '>=1', replace: './StatusBar.tsx', note: 'drives the simulated status bar' },
])
