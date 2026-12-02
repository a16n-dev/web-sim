import { app, getState, hardware } from 'web-sim/runtime'

const IOS_FONTS = [
  'Academy Engraved LET', 'American Typewriter', 'Arial', 'Arial Hebrew', 'Avenir', 'Avenir Next', 'Baskerville',
  'Bodoni 72', 'Chalkboard SE', 'Charter', 'Cochin', 'Copperplate', 'Courier New', 'Didot', 'Futura', 'Georgia',
  'Gill Sans', 'Helvetica', 'Helvetica Neue', 'Hoefler Text', 'Menlo', 'Noteworthy', 'Optima', 'Palatino',
  'Papyrus', 'Rockwell', 'Savoye LET', 'Snell Roundhand', 'System', 'Times New Roman', 'Trebuchet MS', 'Verdana',
  'Zapfino',
]

const ANDROID_FONTS = ['normal', 'notoserif', 'sans-serif', 'sans-serif-light', 'sans-serif-thin', 'sans-serif-condensed', 'sans-serif-medium', 'serif', 'Roboto', 'monospace']

/**
 * `ExponentConstants` as a development build on the simulated phone reports it. `Constants.expoConfig` and
 * `Constants.manifest` are the app's `app.json`.
 */
function createModule() {
  const { device, orientation } = getState()
  const info = hardware(device)
  const ios = device.platform === 'ios'
  const config = app().config ?? { name: app().name, slug: app().slug, version: app().version }
  const scheme = Array.isArray(config.scheme) ? config.scheme[0] : config.scheme
  // iOS hides the status bar in landscape on devices with a cutout.
  const statusBarHeight = ios && orientation === 'landscape' && device.cutout.kind !== 'none' ? 0 : device.statusBarHeight
  const appWindow = window as Window & { __webSimConstantsSession?: string }
  appWindow.__webSimConstantsSession ??= `${Date.now()}-${Math.floor(Math.random() * 1e9)}`
  const userAgent = ios
    ? `Mozilla/5.0 (iPhone; CPU iPhone OS ${device.osVersion.replace(/\./g, '_')} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148`
    : `Mozilla/5.0 (Linux; Android ${info.osRelease ?? device.osVersion}; ${info.modelName} Build/${info.osBuildId}; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Mobile Safari/537.36`
  return {
    name: 'ExponentConstants',
    appOwnership: null,
    executionEnvironment: 'bare',
    sessionId: appWindow.__webSimConstantsSession,
    isHeadless: false,
    isDetached: false,
    debugMode: true,
    expoVersion: null,
    expoRuntimeVersion: null,
    linkingUri: scheme ? `${scheme}://` : '',
    experienceUrl: '',
    deviceName: ios ? 'iPhone' : info.modelName,
    deviceYearClass: info.yearClass,
    systemVersion: Number.parseFloat(ios ? device.osVersion : (info.osRelease ?? device.osVersion)),
    systemFonts: ios ? IOS_FONTS : ANDROID_FONTS,
    statusBarHeight,
    manifest: config,
    manifest2: null,
    platform: ios
      ? {
          ios: {
            buildNumber: config.ios?.buildNumber ?? '1',
            platform: info.modelId ?? 'iPhone',
            model: info.modelName,
            userInterfaceIdiom: 'handset',
            systemVersion: device.osVersion,
          },
        }
      : { android: { versionCode: config.android?.versionCode ?? 1 } },
    async getWebViewUserAgentAsync() {
      return userAgent
    },
  }
}

export default createModule()
