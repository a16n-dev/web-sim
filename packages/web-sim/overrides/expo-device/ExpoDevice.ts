import { getState, hardware, sessionValue } from 'web-sim/runtime'

/** `DeviceType` from `Device.types`. */
const PHONE = 1

/** Android's `PackageManager` features a modern phone reports. */
const ANDROID_FEATURES = [
  'android.hardware.bluetooth',
  'android.hardware.bluetooth_le',
  'android.hardware.camera',
  'android.hardware.camera.any',
  'android.hardware.camera.autofocus',
  'android.hardware.camera.flash',
  'android.hardware.camera.front',
  'android.hardware.faketouch',
  'android.hardware.fingerprint',
  'android.hardware.location',
  'android.hardware.location.gps',
  'android.hardware.location.network',
  'android.hardware.microphone',
  'android.hardware.nfc',
  'android.hardware.screen.landscape',
  'android.hardware.screen.portrait',
  'android.hardware.sensor.accelerometer',
  'android.hardware.sensor.barometer',
  'android.hardware.sensor.compass',
  'android.hardware.sensor.gyroscope',
  'android.hardware.sensor.light',
  'android.hardware.sensor.proximity',
  'android.hardware.sensor.stepcounter',
  'android.hardware.sensor.stepdetector',
  'android.hardware.telephony',
  'android.hardware.touchscreen',
  'android.hardware.touchscreen.multitouch',
  'android.hardware.usb.host',
  'android.hardware.wifi',
  'android.hardware.wifi.direct',
  'android.software.webview',
]

/** When the simulated phone booted: a few days before the shell opened, the same for every copy of this module. */
function bootTime(): number {
  return sessionValue('expo-device:boot', () => Date.now() - Math.round((2 + Math.random() * 3) * 86_400_000))
}

/**
 * The native module as the simulated phone answers. Android-only methods exist only on Android, so the JS layer
 * throws `UnavailabilityError` for them on iOS, as it does on an iPhone.
 */
function createModule() {
  const { device } = getState()
  const info = hardware(device)
  const ios = device.platform === 'ios'
  const common = {
    isDevice: true,
    brand: info.brand,
    manufacturer: info.manufacturer,
    modelName: info.modelName,
    modelId: ios ? (info.modelId ?? null) : null,
    designName: ios ? null : (info.designName ?? null),
    productName: ios ? null : (info.productName ?? null),
    deviceType: PHONE,
    deviceYearClass: info.yearClass,
    totalMemory: info.totalMemory,
    supportedCpuArchitectures: info.cpuArchitectures,
    osName: ios ? 'iOS' : 'Android',
    osVersion: ios ? device.osVersion : (info.osRelease ?? device.osVersion),
    osBuildId: info.osBuildId,
    osInternalBuildId: info.osBuildId,
    osBuildFingerprint: ios ? null : (info.osBuildFingerprint ?? null),
    platformApiLevel: ios ? null : Number(device.osVersion),
    // iOS 16 and later give apps without the entitlement the generic name.
    deviceName: ios ? 'iPhone' : info.modelName,
    async getDeviceTypeAsync() {
      return PHONE
    },
    async getUptimeAsync() {
      return Date.now() - bootTime()
    },
    async isRootedExperimentalAsync() {
      return false
    },
  }
  if (ios) {
    return common
  }
  return {
    ...common,
    async getMaxMemoryAsync() {
      return 512 * 1024 * 1024
    },
    async isSideLoadingEnabledAsync() {
      return false
    },
    async getPlatformFeaturesAsync() {
      return ANDROID_FEATURES
    },
    async hasPlatformFeatureAsync(feature: string) {
      return ANDROID_FEATURES.includes(feature)
    },
  }
}

export default createModule()
