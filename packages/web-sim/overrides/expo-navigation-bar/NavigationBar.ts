import { platform } from 'web-sim/runtime'
// Resolved inside the package: its Android JS layer, which a browser never loads, and the stub every other platform
// gets.
// @ts-expect-error -- a file of the package, not of this folder
import * as android from './NavigationBar.android.js'
// @ts-expect-error -- the file this one replaces
import * as other from 'web-sim:original'

/**
 * expo-navigation-bar's JS layer for the simulated platform: Android's, driving the drawn navigation bar through the
 * native module, or the stub iOS gets, which warns and does nothing.
 */
type Layer = typeof import('expo-navigation-bar')

function layer(): Layer {
  return (platform() === 'android' ? android : other) as Layer
}

export function NavigationBar(props: Parameters<Layer['NavigationBar']>[0]) {
  // The platform is fixed for a run: switching it reloads the app.
  return layer().NavigationBar(props)
}
NavigationBar.setStyle = (style: Parameters<Layer['setStyle']>[0]) => layer().NavigationBar.setStyle(style)
NavigationBar.setHidden = (hidden: boolean) =>
  (layer().NavigationBar as unknown as { setHidden?: (hidden: boolean) => void }).setHidden?.(hidden)

export const setStyle = NavigationBar.setStyle

export function addVisibilityListener(listener: Parameters<Layer['addVisibilityListener']>[0]) {
  return layer().addVisibilityListener(listener)
}

export function setVisibilityAsync(visibility: Parameters<Layer['setVisibilityAsync']>[0]) {
  return layer().setVisibilityAsync(visibility)
}

export function getVisibilityAsync() {
  return layer().getVisibilityAsync()
}

export function useVisibility() {
  return layer().useVisibility()
}
