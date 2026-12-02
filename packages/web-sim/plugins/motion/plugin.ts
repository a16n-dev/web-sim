import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'motion',
  packages: ['expo-sensors'],
  overrides: './overrides',
  shell: './shell.tsx',
})
