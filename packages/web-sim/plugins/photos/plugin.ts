import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'photos',
  // A WebView's file inputs pick from the same library.
  packages: ['expo-image-picker', 'expo-media-library', 'react-native-webview'],
  overrides: './overrides',
  shell: './shell.tsx',
})
