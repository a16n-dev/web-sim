import { getState, requestPermission, getPermission, showDialog } from 'web-sim/runtime'

const AuthenticationType = { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 } as const
const SecurityLevel = { NONE: 0, BIOMETRIC_STRONG: 3 } as const

type Options = { promptMessage?: string; cancelLabel?: string; disableDeviceFallback?: boolean; fallbackLabel?: string }

/** Face ID on an iPhone without a home button; Touch ID with one; a fingerprint sensor on Android. */
function sensor(): 'face' | 'touch' | 'fingerprint' {
  const { device } = getState()
  if (device.platform === 'android') {
    return 'fingerprint'
  }
  return device.navigation === 'home-button' ? 'touch' : 'face'
}

/** Face ID the user turned off for the app is reported as unavailable, as iOS reports it. */
function faceIdDenied(): boolean {
  return sensor() === 'face' && getPermission('face-id').status === 'denied'
}

/**
 * The simulated phone's biometrics: the sensor is there and enrolled. `authenticateAsync` shows the system prompt,
 * after iOS's one-time Face ID permission prompt, and maps what the sensor saw to the module's result.
 */
export default {
  async hasHardwareAsync() {
    return true
  },
  async isEnrolledAsync() {
    return !faceIdDenied()
  },
  async getEnrolledLevelAsync() {
    return faceIdDenied() ? SecurityLevel.NONE : SecurityLevel.BIOMETRIC_STRONG
  },
  async supportedAuthenticationTypesAsync() {
    return [sensor() === 'face' ? AuthenticationType.FACIAL_RECOGNITION : AuthenticationType.FINGERPRINT]
  },
  async authenticateAsync(options: Options) {
    if (sensor() === 'face') {
      const permission = await requestPermission('face-id')
      if (!permission.granted) {
        return { success: false, error: 'not_available' }
      }
    }
    const { button } = await showDialog({ kind: 'biometric', reason: options.promptMessage, cancelLabel: options.cancelLabel })
    switch (button) {
      case 0:
        return { success: true }
      case 1:
        return { success: false, error: 'authentication_failed' }
      case -1:
        return { success: false, error: 'system_cancel' }
      default:
        return { success: false, error: 'user_cancel' }
    }
  },
  async cancelAuthenticate() {},
}
