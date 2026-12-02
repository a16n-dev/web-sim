import type { ComponentType } from 'react'
import type { Device, Insets, Orientation, Platform } from '../devices/types.ts'
import type { SimState } from '../runtime/index.ts'

export type PluginState = Record<string, unknown>

/**
 * What a plugin's actions, setup and panel get: its state, and its event channel to the overrides running in the
 * app.
 */
export type PluginContext<S extends PluginState> = {
  state(): S
  set(patch: Partial<S>): void
  /** Sends an event to the app's side: the overrides listening with `plugin(id).on(event, ...)`. */
  emit(event: string, payload?: unknown): void
  /** Listens to events the app's side sends with `plugin(id).emit(event, ...)`. */
  on(event: string, listener: (payload: unknown) => void): () => void
  sim(): SimState
}

/** What plugins draw in the status bar. Later plugins' items win. */
export type StatusBarItems = {
  battery?: { level: number; charging: boolean; lowPower?: boolean }
  connection?: 'wifi' | 'cellular' | 'none'
  airplaneMode?: boolean
}

export type PanelProps<S extends PluginState> = {
  state: S
  set(patch: Partial<S>): void
  emit(event: string, payload?: unknown): void
  run(action: string, args?: unknown): unknown
  sim: SimState
}

/**
 * What a plugin's `Overlay` gets: its state and context, and the screen it draws on. Sizes are in points, in the
 * current orientation.
 */
export type OverlayProps<S extends PluginState> = {
  state: S
  context: PluginContext<S>
  run(action: string, args?: unknown): unknown
  sim: SimState
  device: Device
  orientation: Orientation
  screen: { width: number; height: number }
  insets: Insets
}

/**
 * The shell's half of a plugin: the state it keeps for the simulated phone, the panel that shows and changes it, and
 * the actions the panel and the CLI can run. The app's half is the plugin's overrides, which read and change the same
 * state through `plugin(id)` from `web-sim/runtime`.
 *
 * State is plain JSON. It is kept per app in the shell's localStorage unless `persist` is false, so a scenario set up
 * in the panel survives reloads.
 */
export type ShellPlugin<S extends PluginState = PluginState> = {
  id: string
  title: string
  icon?: ComponentType<{ size?: number }>
  /** The platforms the panel shows on. Default both. */
  platforms?: Platform[]
  initialState: S
  persist?: boolean
  Panel?: ComponentType<PanelProps<S>>
  /** Named operations, run by the panel and by `web-sim run <plugin> <action> [json]`. */
  actions?: Record<string, (context: PluginContext<S>, args: unknown) => unknown>
  /** What the status bar shows for this plugin's state. */
  statusBar?: (state: S, sim: SimState) => StatusBarItems
  /**
   * Drawn on the device's screen: over the app, under the system bars (status bar, home indicator, navigation bar)
   * and the system's dialogs. It fills the screen and takes no presses itself (`pointer-events: none`); what it
   * draws sets `pointer-events: auto` to take them. The on-screen keyboard is one.
   */
  Overlay?: ComponentType<OverlayProps<S>>
  /** Runs once when the shell starts, for timers and listeners. Returns its cleanup. */
  setup?: (context: PluginContext<S>) => void | (() => void)
}

export function defineShellPlugin<S extends PluginState>(plugin: ShellPlugin<S>): ShellPlugin<S> {
  return plugin
}
