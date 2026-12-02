import ReactNative, { Dimensions, PixelRatio as WebPixelRatio, StatusBar as LibraryStatusBar } from 'react-native'
import { getState } from '../../runtime/index.ts'

export * from 'react-native'

const { device } = getState()

type PlatformSpec<T> = { ios?: T; android?: T; native?: T; default?: T; web?: T }

/**
 * App code sees the simulated device's platform. A platform change reloads the app, so it is read once.
 */
export const Platform = {
  OS: device.platform,
  Version: device.platform === 'ios' ? device.osVersion : Number(device.osVersion),
  isPad: false,
  isTV: false,
  isVision: false,
  isTesting: false,
  constants:
    device.platform === 'ios'
      ? { osVersion: device.osVersion, systemName: 'iOS', interfaceIdiom: 'phone', isTesting: false }
      : { Version: Number(device.osVersion), Release: device.osVersion, Model: device.label, Brand: 'google', isTesting: false },
  select<T>(spec: PlatformSpec<T>): T | undefined {
    return device.platform in spec ? spec[device.platform] : 'native' in spec ? spec.native : spec.default
  },
}

export const PixelRatio = {
  ...WebPixelRatio,
  get: () => device.pixelRatio,
  getPixelSizeForLayoutSize: (size: number) => Math.round(size * device.pixelRatio),
  roundToNearestPixel: (size: number) => Math.round(size * device.pixelRatio) / device.pixelRatio,
}

/**
 * `Dimensions`' scale is the phone's pixel ratio. react-native-web reads the frame's devicePixelRatio, which is the
 * screen's ratio times the shell's zoom. Patched in place, so react-native-web's own `useWindowDimensions` sees it.
 */
const libraryGet = Dimensions.get.bind(Dimensions)
const scaled = new WeakMap<object, ReturnType<typeof Dimensions.get>>()
Dimensions.get = (dimension) => {
  const measured = libraryGet(dimension)
  let result = scaled.get(measured)
  if (result === undefined) {
    result = { ...measured, scale: device.pixelRatio }
    scaled.set(measured, result)
  }
  return result
}

/** On Android the status bar's height is a constant the app reads. */
export const StatusBar = Object.assign(LibraryStatusBar, {
  currentHeight: device.platform === 'android' ? device.statusBarHeight : undefined,
})

export default { ...ReactNative, Platform, PixelRatio, StatusBar }
