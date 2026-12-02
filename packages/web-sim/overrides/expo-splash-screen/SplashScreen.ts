import { getHost } from 'web-sim/runtime'

/**
 * The splash screen from `app.json`, drawn by the shell over the app at launch. It hides on the app's first render,
 * or, once `preventAutoHideAsync` is called, when the app hides it.
 */
let options: { duration?: number; fade?: boolean } = {}

export function setOptions(next: { duration?: number; fade?: boolean }) {
  options = { ...options, ...next }
}

export function preventAutoHideAsync(): Promise<boolean> {
  getHost().preventAutoHideSplash()
  return Promise.resolve(true)
}

export function hide() {
  getHost().hideSplash(options)
}

export function hideAsync(): Promise<void> {
  hide()
  return Promise.resolve()
}
