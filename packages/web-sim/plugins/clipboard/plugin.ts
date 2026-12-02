import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'clipboard',
  packages: ['expo-clipboard'],
  overrides: './overrides',
  shell: './shell.tsx',
})
