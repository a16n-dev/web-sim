import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'camera',
  // The system camera that expo-image-picker opens sees the same feeds.
  packages: ['expo-camera', 'expo-image-picker'],
  overrides: './overrides',
  shell: './shell.tsx',
})
