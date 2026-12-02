import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'notifications',
  packages: ['expo-notifications'],
  overrides: './overrides',
  shell: './shell.tsx',
})
