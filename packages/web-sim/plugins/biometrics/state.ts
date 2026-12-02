import type { BiometricSensor, Device, LogEntry } from '../../src/runtime/index.ts'

/** The phone's biometrics, set in the panel and reported by `expo-local-authentication`. */
export type BiometricsState = {
  enrolled: boolean
  /** The sensor, or null for what the device has. */
  sensor: BiometricSensor | null
  /** What the next scan does: wait for an answer in the prompt or the panel, or match or fail by itself. */
  next: 'ask' | 'match' | 'fail'
  /** The reason the prompt waiting for an answer gives, or null when none is waiting. */
  prompt: string | null
  /** The authentications the app asked for, with their reasons and results. */
  log: LogEntry[]
}

export const INITIAL_BIOMETRICS: BiometricsState = { enrolled: true, sensor: null, next: 'ask', prompt: null, log: [] }

/** Face ID on an iPhone without a home button; Touch ID with one; a fingerprint sensor on Android. */
export function deviceSensor(device: Device): BiometricSensor {
  if (device.platform === 'android') {
    return 'fingerprint'
  }
  return device.navigation === 'home-button' ? 'touch' : 'face'
}

/** The sensor in use: the panel's, as the platform has it, or the device's own. */
export function sensorOf(state: BiometricsState, device: Device): BiometricSensor {
  const sensor = state.sensor ?? deviceSensor(device)
  if (device.platform === 'android' && sensor === 'touch') {
    return 'fingerprint'
  }
  if (device.platform === 'ios' && sensor === 'fingerprint') {
    return 'touch'
  }
  return sensor
}

export const SENSOR_LABELS = {
  ios: { face: 'Face ID', touch: 'Touch ID' },
  android: { face: 'Face', fingerprint: 'Fingerprint' },
} as const
