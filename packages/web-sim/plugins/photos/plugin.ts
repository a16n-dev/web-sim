import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'photos',
  packages: ['expo-image-picker', 'expo-media-library'],
  overrides: './overrides',
  shell: './shell.tsx',
})
