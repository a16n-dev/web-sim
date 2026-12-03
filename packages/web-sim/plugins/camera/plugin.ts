import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'camera',
  // The system camera that expo-image-picker and a WebView's file inputs open sees the same feeds.
  packages: ['expo-camera', 'expo-image-picker', 'react-native-webview'],
  overrides: './overrides',
  shell: './shell.tsx',
})
