import { getState } from 'web-sim/runtime'

/** The library's platform checks, against the simulated device rather than the web. */
export function isIOS() {
  return getState().device.platform === 'ios'
}

export function isAndroid() {
  return getState().device.platform === 'android'
}

export function getAndroidVersion() {
  return Number.parseInt(getState().device.osVersion, 10)
}
