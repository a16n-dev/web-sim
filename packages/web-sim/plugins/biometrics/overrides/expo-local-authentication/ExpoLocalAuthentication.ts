import { appendLog, getState, platform, plugin, requestPermission, getPermission, showDialog } from 'web-sim/runtime'
import { type BiometricsState, INITIAL_BIOMETRICS, sensorOf } from '../../state.ts'

const AuthenticationType = { FINGERPRINT: 1, FACIAL_RECOGNITION: 2 } as const
const SecurityLevel = { NONE: 0, BIOMETRIC_STRONG: 3 } as const

type Options = { promptMessage?: string; cancelLabel?: string; disableDeviceFallback?: boolean; fallbackLabel?: string }

type Result = { success: true } | { success: false; error: string }

const RESULTS: Record<string, string> = {
  success: 'matched',
  authentication_failed: 'failed',
  user_cancel: 'cancelled',
  system_cancel: 'cancelled by the app',
  not_enrolled: 'not enrolled',
  not_available: 'Face ID off for the app',
}

const biometrics = () => plugin<BiometricsState>('biometrics', INITIAL_BIOMETRICS)

const sensor = () => sensorOf(biometrics().get(), getState().device)

/** Face ID the user turned off for the app is reported as unavailable, as iOS reports it. */
function faceIdDenied(): boolean {
  return platform() === 'ios' && sensor() === 'face' && getPermission('face-id').status === 'denied'
}

function enrolled(): boolean {
  return biometrics().get().enrolled && !faceIdDenied()
}

function logged(reason: string, result: Result): Result {
  const outcome = RESULTS[result.success ? 'success' : result.error] ?? (result.success ? 'success' : result.error)
  biometrics().set({ log: appendLog(biometrics().get().log, `${reason || 'No reason'}: ${outcome}`, 10) })
  return result
}

/**
 * The simulated phone's biometrics, as the panel sets them: the sensor, whether a face or finger is enrolled, and
 * what each scan does. `authenticateAsync` shows the system prompt, after iOS's one-time Face ID permission prompt,
 * and maps what the sensor saw to the module's result.
 */
export default {
  async hasHardwareAsync() {
    return true
  },
  async isEnrolledAsync() {
    return enrolled()
  },
  async getEnrolledLevelAsync() {
    return enrolled() ? SecurityLevel.BIOMETRIC_STRONG : SecurityLevel.NONE
  },
  async supportedAuthenticationTypesAsync() {
    return [sensor() === 'face' ? AuthenticationType.FACIAL_RECOGNITION : AuthenticationType.FINGERPRINT]
  },
  async authenticateAsync(options: Options): Promise<Result> {
    const reason = options.promptMessage ?? ''
    if (!biometrics().get().enrolled) {
      return logged(reason, { success: false, error: 'not_enrolled' })
    }
    const kind = sensor()
    if (platform() === 'ios' && kind === 'face') {
      const permission = await requestPermission('face-id')
      if (!permission.granted) {
        return logged(reason, { success: false, error: 'not_available' })
      }
    }
    biometrics().set({ prompt: reason })
    biometrics().emit('prompt')
    try {
      const { button } = await showDialog({ kind: 'biometric', reason: options.promptMessage, cancelLabel: options.cancelLabel, sensor: kind })
      switch (button) {
        case 0:
          return logged(reason, { success: true })
        case 1:
          return logged(reason, { success: false, error: 'authentication_failed' })
        case -1:
          return logged(reason, { success: false, error: 'system_cancel' })
        default:
          return logged(reason, { success: false, error: 'user_cancel' })
      }
    } finally {
      biometrics().set({ prompt: null })
    }
  },
  async cancelAuthenticate() {
    biometrics().emit('cancel')
  },
}
