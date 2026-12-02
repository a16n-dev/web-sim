import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'contacts',
  packages: ['expo-contacts'],
  overrides: './overrides',
  shell: './shell.tsx',
})
