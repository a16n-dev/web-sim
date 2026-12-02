export type Platform = 'ios' | 'android'

export type Orientation = 'portrait' | 'landscape'

export type Appearance = 'light' | 'dark'

export type Insets = { top: number; right: number; bottom: number; left: number }

/**
 * What cuts into the top of the screen in portrait. Sizes are in points (iOS) or dp (Android).
 */
export type Cutout =
  | { kind: 'island'; width: number; height: number; top: number }
  | { kind: 'notch'; width: number; height: number }
  | { kind: 'punch-hole'; diameter: number; top: number }
  | { kind: 'none' }

/**
 * What the device reports about itself, as `expo-device` and `expo-constants` give it on that phone. Optional: a
 * device without it reports its label as the model, and generic values for the rest.
 */
export type DeviceHardware = {
  /** `Build.BRAND` on Android ('google'), 'Apple' on iOS. */
  brand: string
  manufacturer: string
  /** The marketing name: 'iPhone 17 Pro', or Android's `Build.MODEL`. Defaults to the label. */
  modelName?: string
  /** iOS's machine identifier ('iPhone18,1'). */
  modelId?: string
  /** Android's `Build.DEVICE`, the board's code name ('tokay'). */
  designName?: string
  /** Android's `Build.PRODUCT`. */
  productName?: string
  /** The OS's user-facing version when `osVersion` is an API level: '15' for Android API 35. */
  osRelease?: string
  /** The OS build: '23A341' on iOS, `Build.DISPLAY` on Android. */
  osBuildId: string
  /** Android's `Build.FINGERPRINT`. */
  osBuildFingerprint?: string
  /** The year the device's hardware is typical of. */
  yearClass: number
  /** RAM, in bytes. */
  totalMemory: number
  /** Storage, in bytes. */
  totalStorage: number
  cpuArchitectures: string[]
}

export type Device = {
  id: string
  label: string
  platform: Platform
  /** The OS version the device reports, as `Platform.Version` gives it: '27.0' on iOS, the API level on Android. */
  osVersion: string
  /** The screen in portrait, in points (iOS) or dp (Android). 1 CSS pixel is 1 point. */
  screen: { width: number; height: number }
  pixelRatio: number
  /** The screen's corner radius, in points. */
  cornerRadius: number
  cutout: Cutout
  /** The safe-area insets the OS reports, per orientation. Landscape is rotated with the cutout on the left. */
  insets: Record<Orientation, Insets>
  /** The status bar's height in portrait. In landscape iOS hides it on devices with a cutout. */
  statusBarHeight: number
  /** How the OS is navigated: the iOS home indicator or home button, or Android's gesture bar or three buttons. */
  navigation: 'home-indicator' | 'home-button' | 'gesture' | 'three-button'
  /** What the device reports about its hardware and OS build. */
  hardware?: DeviceHardware
  /**
   * A generic device whose screen can be resized, as Chrome's responsive mode: by dragging its edges or typing a
   * size. `screen` is its starting size; the bounds are in portrait points.
   */
  resizable?: { min: { width: number; height: number }; max: { width: number; height: number } }
  /** How the drawn frame looks. */
  frame: {
    /** The bezel's width around the screen, in points. */
    bezel: number
    /** The body colour. */
    color: string
    /** Extra chin and forehead, for devices with a home button. */
    chin?: number
  }
}
