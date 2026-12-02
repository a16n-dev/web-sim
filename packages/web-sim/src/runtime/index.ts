import { useSyncExternalStore } from 'react'
import { DEFAULT_DEVICE_ID, DEVICES } from '../devices/catalog.ts'
import type { Appearance, Device, Insets, Orientation, Platform } from '../devices/types.ts'

export type { Appearance, Cutout, Device, Insets, Orientation, Platform } from '../devices/types.ts'

/**
 * The simulator's state, as the device would report it to the app.
 */
export type SimState = {
  device: Device
  orientation: Orientation
  appearance: Appearance
}

export type StatusBarStyle = 'light' | 'dark' | 'auto'

/**
 * The shell's side of the simulator. It lives on the shell's window; the app reaches it through `window.parent`,
 * which works because both share an origin. Overrides talk to it through this module and keep no state of their
 * own, because a module an override imports can be loaded twice: once in the pre-bundle, once as source.
 */
export interface SimHost {
  getState(): SimState
  subscribe(listener: () => void): () => void
  /** What the app's status bar components ask for. The last call wins. */
  setStatusBar(update: { style?: StatusBarStyle; hidden?: boolean }): void
}

declare global {
  interface Window {
    __webSimHost?: SimHost
    __webSimBackListeners?: Set<() => boolean>
  }
}

let fallback: SimHost | null = null

/**
 * A host for the app opened on its own, outside the shell: the default device, never changing.
 */
function fallbackHost(): SimHost {
  const state: SimState = {
    device: DEVICES.find((device) => device.id === DEFAULT_DEVICE_ID)!,
    orientation: 'portrait',
    appearance: 'light',
  }
  return { getState: () => state, subscribe: () => () => undefined, setStatusBar: () => undefined }
}

export function getHost(): SimHost {
  if (window.__webSimHost !== undefined) {
    return window.__webSimHost
  }
  try {
    if (window.parent !== window && window.parent.__webSimHost !== undefined) {
      return window.parent.__webSimHost
    }
  } catch {
    // A parent on another origin.
  }
  fallback ??= fallbackHost()
  return fallback
}

export function getState(): SimState {
  return getHost().getState()
}

export function subscribe(listener: () => void): () => void {
  return getHost().subscribe(listener)
}

export function useSimState(): SimState {
  return useSyncExternalStore(subscribe, getState)
}

export function platform(): Platform {
  return getState().device.platform
}

/** The screen's size in the current orientation. */
export function screenSize(state: SimState = getState()): { width: number; height: number } {
  const { width, height } = state.device.screen
  return state.orientation === 'portrait' ? { width, height } : { width: height, height: width }
}

export function insets(state: SimState = getState()): Insets {
  return state.device.insets[state.orientation]
}

export function setStatusBar(update: { style?: StatusBarStyle; hidden?: boolean }): void {
  getHost().setStatusBar(update)
}

/**
 * Android's back button. Listeners run newest first until one returns true, as `BackHandler` runs them.
 */
export function addBackListener(listener: () => boolean): () => void {
  const listeners = (window.__webSimBackListeners ??= new Set())
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Presses back in the app's window: the listeners first, then the browser history, which expo-router and React
 * Navigation keep in step with the screens on the web. Returns whether anything handled it.
 */
export function pressBack(appWindow: Window = window): boolean {
  const listeners = [...(appWindow.__webSimBackListeners ?? [])].reverse()
  if (listeners.some((listener) => listener())) {
    return true
  }
  if (appWindow.history.length > 1) {
    appWindow.history.back()
    return true
  }
  return false
}
