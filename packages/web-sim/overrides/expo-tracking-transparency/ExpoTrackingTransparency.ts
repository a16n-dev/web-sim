import { getPermission, platform, requestPermission } from 'web-sim/runtime'

const NO_ID = '00000000-0000-0000-0000-000000000000'

/** The advertising ID: iOS shares it only once tracking is allowed; Android always has one. */
function advertisingId(): string {
  if (platform() === 'android') {
    return '38400000-8cf0-11bd-b23e-10b96e40000d'
  }
  return getPermission('tracking').granted ? 'A1B2C3D4-E5F6-4711-8899-AABBCCDDEEFF' : NO_ID
}

/**
 * The tracking module on the simulated phone. The module's JS layer answers for Android itself (granted, no prompt);
 * on iOS the permission goes through the simulator's App Tracking Transparency prompt.
 */
export default {
  async getPermissionsAsync() {
    return getPermission('tracking')
  },
  async requestPermissionsAsync() {
    return requestPermission('tracking')
  },
  getAdvertisingId() {
    return advertisingId()
  },
  async getAdvertisingIdAsync() {
    return advertisingId()
  },
}
