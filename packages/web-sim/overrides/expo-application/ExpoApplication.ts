import { app, platform } from 'web-sim/runtime'

/** `ApplicationReleaseType.DEVELOPMENT`: a development build installed on the phone. */
const DEVELOPMENT = 3

/** A value made once per app and kept in localStorage, as the OS keeps it until the app is deleted. */
function kept(name: string, create: () => string): string {
  const key = `web-sim:expo-application:${app().slug}:${name}`
  try {
    const stored = localStorage.getItem(key)
    if (stored !== null) {
      return stored
    }
    const value = create()
    localStorage.setItem(key, value)
    return value
  } catch {
    return create()
  }
}

function hex(length: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(length / 2)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function installationTime(): number {
  return Number(kept('installed', () => String(Date.now())))
}

/**
 * `ExpoApplication` as the simulated phone answers for the app in `app.json`: its name, the platform's bundle ID or
 * package, `version`, and the iOS `buildNumber` or Android `versionCode`.
 */
function createModule() {
  const info = app()
  const config = info.config ?? {}
  const ios = platform() === 'ios'
  const applicationId = ios
    ? (config.ios?.bundleIdentifier ?? config.android?.package ?? info.bundleId)
    : (config.android?.package ?? config.ios?.bundleIdentifier ?? info.bundleId)
  const common = {
    applicationName: info.name,
    applicationId,
    // Read by older versions of the JS layer.
    bundleId: applicationId,
    nativeApplicationVersion: info.version,
    nativeBuildVersion: ios ? String(config.ios?.buildNumber ?? '1') : String(config.android?.versionCode ?? 1),
    async getInstallationTimeAsync() {
      return installationTime()
    },
  }
  if (ios) {
    return {
      ...common,
      async getIosIdForVendorAsync() {
        return kept('idfv', () => crypto.randomUUID().toUpperCase())
      },
      async getApplicationReleaseTypeAsync() {
        return DEVELOPMENT
      },
      async getStoreEnvironmentAsync() {
        return 'xcode'
      },
      async getPushNotificationServiceEnvironmentAsync() {
        return 'development'
      },
    }
  }
  return {
    ...common,
    androidId: kept('android-id', () => hex(16)),
    async getInstallReferrerAsync() {
      return 'utm_source=google-play&utm_medium=organic'
    },
    async getLastUpdateTimeAsync() {
      return installationTime()
    },
  }
}

export default createModule()
