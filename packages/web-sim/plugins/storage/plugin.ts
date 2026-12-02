import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'storage',
  packages: ['expo-secure-store', 'expo-file-system'],
  overrides: './overrides',
  shell: './shell.tsx',
})
