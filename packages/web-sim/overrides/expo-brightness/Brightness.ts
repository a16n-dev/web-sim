import { createPermissionHook, PermissionStatus, type PermissionResponse } from 'expo'
import { getHost, platform, sessionValue, subscribe } from 'web-sim/runtime'

export const BrightnessMode = { UNKNOWN: 0, AUTOMATIC: 1, MANUAL: 2 } as const
export type BrightnessMode = (typeof BrightnessMode)[keyof typeof BrightnessMode]

export type BrightnessEvent = { brightness: number }

export { PermissionStatus } from 'expo'

/**
 * The shell holds the screen's brightness and dims the drawn screen to match. On iOS the app sets the screen's own
 * brightness. On Android it sets its window's, which lasts until the app restarts, over the system's level.
 */
type AndroidBrightness = { system: number; mode: BrightnessMode }

function android(): AndroidBrightness {
  return sessionValue('expo-brightness:android', () => ({ system: getHost().getBrightness(), mode: BrightnessMode.AUTOMATIC as BrightnessMode }))
}

/** The app's window brightness on Android, for this run of the app. */
const appWindow = window as Window & { __webSimWindowBrightness?: number }

function clamp(value: number, name: string): number {
  const clamped = Math.max(0, Math.min(value, 1))
  if (Number.isNaN(clamped)) {
    throw new TypeError(`${name} cannot be called with ${value}`)
  }
  return clamped
}

if (platform() === 'android' && appWindow.__webSimWindowBrightness === undefined) {
  // A restarted app no longer overrides the system's level.
  getHost().setBrightness(android().system)
}

const granted: PermissionResponse = { status: PermissionStatus.GRANTED, granted: true, canAskAgain: true, expires: 'never' }

export async function isAvailableAsync(): Promise<boolean> {
  return true
}

export async function getBrightnessAsync(): Promise<number> {
  return getHost().getBrightness()
}

export async function setBrightnessAsync(brightnessValue: number): Promise<void> {
  const level = clamp(brightnessValue, 'setBrightnessAsync')
  if (platform() === 'android') {
    appWindow.__webSimWindowBrightness = level
  }
  getHost().setBrightness(level)
}

export async function getSystemBrightnessAsync(): Promise<number> {
  return platform() === 'android' ? android().system : getBrightnessAsync()
}

export async function setSystemBrightnessAsync(brightnessValue: number): Promise<void> {
  const level = clamp(brightnessValue, 'setSystemBrightnessAsync')
  if (platform() !== 'android') {
    return setBrightnessAsync(level)
  }
  const state = android()
  state.system = level
  state.mode = BrightnessMode.MANUAL
  if (appWindow.__webSimWindowBrightness === undefined) {
    getHost().setBrightness(level)
  }
}

export async function restoreSystemBrightnessAsync(): Promise<void> {
  if (platform() === 'android') {
    delete appWindow.__webSimWindowBrightness
    getHost().setBrightness(android().system)
  }
}

export async function isUsingSystemBrightnessAsync(): Promise<boolean> {
  return platform() === 'android' && appWindow.__webSimWindowBrightness === undefined
}

export async function getSystemBrightnessModeAsync(): Promise<BrightnessMode> {
  return platform() === 'android' ? android().mode : BrightnessMode.UNKNOWN
}

export async function setSystemBrightnessModeAsync(brightnessMode: BrightnessMode): Promise<void> {
  if (platform() === 'android' && brightnessMode !== BrightnessMode.UNKNOWN) {
    android().mode = brightnessMode
  }
}

/** iOS needs no permission; Android's `WRITE_SETTINGS` is taken as granted. */
export async function getPermissionsAsync(): Promise<PermissionResponse> {
  return granted
}

export async function requestPermissionsAsync(): Promise<PermissionResponse> {
  return granted
}

export const usePermissions = createPermissionHook({
  getMethod: getPermissionsAsync,
  requestMethod: requestPermissionsAsync,
})

/** Hears the screen's brightness change, from this app or any other copy of the module. */
export function addBrightnessListener(listener: (event: BrightnessEvent) => void): { remove: () => void } {
  let last = getHost().getBrightness()
  const remove = subscribe(() => {
    const brightness = getHost().getBrightness()
    if (brightness !== last) {
      last = brightness
      listener({ brightness })
    }
  })
  return { remove }
}
