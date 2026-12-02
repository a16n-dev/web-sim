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
