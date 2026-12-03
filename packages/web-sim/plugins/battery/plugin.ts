import { definePlugin } from '../../src/node/plugins.ts'

// Without `packages`: every phone has a battery, drawn in the status bar, with expo-battery or not.
export default definePlugin({
  name: 'battery',
  overrides: './overrides',
  shell: './shell.tsx',
})
