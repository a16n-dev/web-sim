import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('react-native-webview', [
  {
    versions: '>=14.0.1 <14.1',
    note: "the library's own iOS and Android WebView over a native view drawn from a headless Chrome page on the dev server (tested with 14.0.1, Expo SDK 58's)",
    // The library's JavaScript runs as on the phone (the platform's WebView, its `Platform` branches); only the native
    // view and module beneath it are web-sim's.
    platform: { device: ['lib/'] },
    files: {
      'lib/WebView.js': './WebView.ts',
      'lib/RNCWebViewNativeComponent.js': './RNCWebViewNativeComponent.tsx',
      'lib/NativeRNCWebViewModule.js': './NativeRNCWebViewModule.ts',
    },
  },
])
