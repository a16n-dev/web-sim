import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'location',
  packages: ['expo-location'],
  overrides: './overrides',
  shell: './shell.tsx',
})
