import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'battery',
  packages: ['expo-battery'],
  overrides: './overrides',
  shell: './shell.tsx',
})
