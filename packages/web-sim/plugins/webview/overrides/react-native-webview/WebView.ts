import { platform } from 'web-sim/runtime'
// The package's web entry renders "does not support this platform"; the platform's own WebView runs instead.
// These resolve from the package's `lib/`, where this file is compiled.
// @ts-expect-error
import AndroidWebView from './WebView.android.js'
// @ts-expect-error
import IOSWebView from './WebView.ios.js'

const WebView = platform() === 'android' ? AndroidWebView : IOSWebView

export default WebView
