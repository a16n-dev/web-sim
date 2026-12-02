import { CodedError, NativeModule, registerWebModule } from 'expo'
import { getHost, getState, subscribe, type Orientation as SimOrientation } from 'web-sim/runtime'

/**
 * expo-screen-orientation's native module, on the simulated device: a lock rotates the device and holds it there,
 * the user's rotations in the shell fire the change event, and the orientation reported is the device's.
 */
const Orientation = { UNKNOWN: 0, PORTRAIT_UP: 1, PORTRAIT_DOWN: 2, LANDSCAPE_LEFT: 3, LANDSCAPE_RIGHT: 4 } as const
const Lock = {
  DEFAULT: 0,
  ALL: 1,
  PORTRAIT: 2,
  PORTRAIT_UP: 3,
  PORTRAIT_DOWN: 4,
  LANDSCAPE: 5,
  LANDSCAPE_LEFT: 6,
  LANDSCAPE_RIGHT: 7,
  OTHER: 8,
  UNKNOWN: 9,
} as const

/** The lock's detail, which the shell does not keep: it only knows portrait, landscape or free. */
type Kept = { lock: number; held: SimOrientation | null; platformLock?: number[] | number }

declare global {
  interface Window {
    __webSimScreenOrientation?: Kept
  }
}

function shellWindow(): Window {
  try {
    return window.parent.__webSimHost !== undefined ? window.parent : window
  } catch {
    return window
  }
}

function held(lock: number): SimOrientation | null {
  if (lock === Lock.PORTRAIT || lock === Lock.PORTRAIT_UP || lock === Lock.PORTRAIT_DOWN) {
    return 'portrait'
  }
  if (lock === Lock.LANDSCAPE || lock === Lock.LANDSCAPE_LEFT || lock === Lock.LANDSCAPE_RIGHT) {
    return 'landscape'
  }
  return null
}

function currentLock(): number {
  const shellLock = getHost().getOrientationLock()
  const kept = shellWindow().__webSimScreenOrientation
  // A lock the shell no longer holds (a new run, or the app unlocked) is forgotten.
  if (kept !== undefined && kept.held === shellLock) {
    return kept.lock
  }
  return shellLock === 'portrait' ? Lock.PORTRAIT_UP : shellLock === 'landscape' ? Lock.LANDSCAPE : Lock.DEFAULT
}

function currentOrientation(): number {
  const lock = currentLock()
  const platformLock = shellWindow().__webSimScreenOrientation?.platformLock
  if (getState().orientation === 'portrait') {
    const down = lock === Lock.PORTRAIT_DOWN || (lock === Lock.OTHER && (platformLock === 9 || (Array.isArray(platformLock) && platformLock.every((item) => item === Orientation.PORTRAIT_DOWN))))
    return down ? Orientation.PORTRAIT_DOWN : Orientation.PORTRAIT_UP
  }
  const right =
    lock === Lock.LANDSCAPE_RIGHT ||
    (lock === Lock.OTHER && (platformLock === 8 || (Array.isArray(platformLock) && platformLock.every((item) => item === Orientation.LANDSCAPE_RIGHT))))
  return right ? Orientation.LANDSCAPE_RIGHT : Orientation.LANDSCAPE_LEFT
}

/** iPhones with a notch or the Dynamic Island do not turn upside down. */
function supports(lock: number): boolean {
  const { device } = getState()
  if (lock === Lock.OTHER || lock === Lock.UNKNOWN) {
    return false
  }
  return !(lock === Lock.PORTRAIT_DOWN && device.platform === 'ios' && device.cutout.kind !== 'none')
}

/** iOS's size classes: compact width in portrait; landscape is compact height, and regular width on the largest. */
function sizeClasses() {
  const { device, orientation } = getState()
  if (device.platform !== 'ios') {
    return {}
  }
  if (orientation === 'portrait') {
    return { horizontalSizeClass: 1, verticalSizeClass: 2 }
  }
  return { horizontalSizeClass: device.screen.width >= 414 ? 2 : 1, verticalSizeClass: 1 }
}

class ExpoScreenOrientation extends NativeModule<{ expoDidUpdateDimensions: (event: unknown) => void }> {
  unsubscribe: (() => void) | null = null

  startObserving() {
    let last = getState().orientation
    this.unsubscribe ??= subscribe(() => {
      const { orientation } = getState()
      if (orientation !== last) {
        last = orientation
        this.emit('expoDidUpdateDimensions', {
          orientationLock: currentLock(),
          orientationInfo: { orientation: currentOrientation(), ...sizeClasses() },
        })
      }
    })
  }

  stopObserving() {
    this.unsubscribe?.()
    this.unsubscribe = null
  }

  async lockAsync(lock: number) {
    if (!Object.values(Lock).includes(lock as never) || lock === Lock.UNKNOWN) {
      throw new TypeError(`Invalid Orientation Lock: ${lock}`)
    }
    if (!supports(lock)) {
      throw new CodedError('ERR_SCREEN_ORIENTATION_UNSUPPORTED_ORIENTATION_LOCK', `This device does not support the orientation lock ${lock}.`)
    }
    shellWindow().__webSimScreenOrientation = { lock, held: held(lock) }
    getHost().setOrientationLock(held(lock))
  }

  /** iOS: an array of orientations. Android: an `ActivityInfo.SCREEN_ORIENTATION_*` constant. */
  async lockPlatformAsync(value: number[] | number) {
    let orientation: SimOrientation | null = null
    if (Array.isArray(value)) {
      const portrait = value.every((item) => item === Orientation.PORTRAIT_UP || item === Orientation.PORTRAIT_DOWN)
      const landscape = value.every((item) => item === Orientation.LANDSCAPE_LEFT || item === Orientation.LANDSCAPE_RIGHT)
      orientation = value.length === 0 ? null : portrait ? 'portrait' : landscape ? 'landscape' : null
    } else {
      orientation = [1, 7, 9, 12].includes(value) ? 'portrait' : [0, 6, 8, 11].includes(value) ? 'landscape' : null
    }
    shellWindow().__webSimScreenOrientation = { lock: Lock.OTHER, held: orientation, platformLock: value }
    getHost().setOrientationLock(orientation)
  }

  async unlockAsync() {
    shellWindow().__webSimScreenOrientation = { lock: Lock.DEFAULT, held: null }
    getHost().setOrientationLock(null)
  }

  async getOrientationAsync() {
    return currentOrientation()
  }

  async getOrientationLockAsync() {
    return currentLock()
  }

  async getPlatformOrientationLockAsync() {
    const lock = currentLock()
    const kept = shellWindow().__webSimScreenOrientation
    if (lock === Lock.OTHER && kept?.platformLock !== undefined) {
      return kept.platformLock
    }
    if (getState().device.platform === 'android') {
      // ActivityInfo.SCREEN_ORIENTATION_*: UNSPECIFIED -1, PORTRAIT 1, LANDSCAPE 0, SENSOR_PORTRAIT 7, SENSOR_LANDSCAPE 6.
      const constants: Record<number, number> = { [Lock.PORTRAIT]: 7, [Lock.PORTRAIT_UP]: 1, [Lock.PORTRAIT_DOWN]: 9, [Lock.LANDSCAPE]: 6, [Lock.LANDSCAPE_LEFT]: 0, [Lock.LANDSCAPE_RIGHT]: 8, [Lock.ALL]: 10 }
      return constants[lock] ?? -1
    }
    const portrait = [Orientation.PORTRAIT_UP]
    const landscape = [Orientation.LANDSCAPE_LEFT, Orientation.LANDSCAPE_RIGHT]
    const masks: Record<number, number[]> = {
      [Lock.PORTRAIT]: portrait,
      [Lock.PORTRAIT_UP]: portrait,
      [Lock.LANDSCAPE]: landscape,
      [Lock.LANDSCAPE_LEFT]: [Orientation.LANDSCAPE_LEFT],
      [Lock.LANDSCAPE_RIGHT]: [Orientation.LANDSCAPE_RIGHT],
    }
    return masks[lock] ?? [...portrait, ...landscape]
  }

  async supportsOrientationLockAsync(lock: number) {
    return supports(lock)
  }
}

export default registerWebModule(ExpoScreenOrientation, 'ExpoScreenOrientation')
