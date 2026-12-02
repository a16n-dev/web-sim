import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'calendar',
  packages: ['expo-calendar'],
  overrides: './overrides',
  shell: './shell.tsx',
})
