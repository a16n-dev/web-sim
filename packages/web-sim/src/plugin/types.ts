import type { ComponentType } from 'react'
import type { Platform } from '../devices/types.ts'
import type { SimState } from '../runtime/index.ts'

export type PluginState = Record<string, unknown>

/**
 * What a plugin's actions, setup and panel get: its state, and its event channel to the overrides running in the
 * app.
 */
export type PluginContext<S extends PluginState> = {
  state(): S
  set(patch: Partial<S>): void
  /** Listens to changes to the state, whoever makes them. */
  subscribe(listener: () => void): () => void
  /** Sends an event to the app's side: the overrides listening with `plugin(id).on(event, ...)`. */
  emit(event: string, payload?: unknown): void
  /** Listens to events the app's side sends with `plugin(id).emit(event, ...)`. */
  on(event: string, listener: (payload: unknown) => void): () => void
  /** How many listeners the app's side has for an event, to tell whether the app is listening at all. */
  listenerCount(event: string): number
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
  /** Runs once when the shell starts, for timers and listeners. Returns its cleanup. */
  setup?: (context: PluginContext<S>) => void | (() => void)
  /**
   * Runs at each new app run (a launch or reload), after the last run's event listeners are dropped: for what
   * belongs to one run, such as a pending answer from the app.
   */
  appStarted?: (context: PluginContext<S>) => void
}

export function defineShellPlugin<S extends PluginState>(plugin: ShellPlugin<S>): ShellPlugin<S> {
  return plugin
}
