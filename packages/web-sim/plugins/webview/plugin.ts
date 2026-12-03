import { definePlugin } from '../../src/node/plugins.ts'
import { webviewHost } from './host.ts'

export default definePlugin({
  name: 'webview',
  packages: ['react-native-webview'],
  overrides: './overrides',
  vite: [webviewHost()],
})
