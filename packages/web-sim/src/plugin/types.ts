import type { ComponentType } from 'react'
import type { Device, Insets, Orientation, Platform } from '../devices/types.ts'
import type { EventInput, Level } from '../node/events/shared.ts'
import type { Dialog, DialogResult, SimState } from '../runtime/index.ts'

export type PluginState = Record<string, unknown>

/**
 * What a plugin's actions, setup and panel get: its state, and its event channel to the overrides running in the
 * app.
 */
export type PluginContext<S extends PluginState> = {
  state(): S
  set(patch: Partial<S>): void
  /** Calls `listener` after each change to the state, from anywhere. Returns its removal. */
  subscribe(listener: () => void): () => void
  /** Sends an event to the app's side: the overrides listening with `plugin(id).on(event, ...)`. */
  emit(event: string, payload?: unknown): void
  /** Listens to events the app's side sends with `plugin(id).emit(event, ...)`. */
  on(event: string, listener: (payload: unknown) => void): () => void
  /** How many listeners the app's side has for an event, to tell whether the app is listening at all. */
  listenerCount(event: string): number
  sim(): SimState
  /**
   * Answers the open system dialogs of a kind as the user would, for actions that stand in for the user (a match on
   * the biometric prompt). Returns how many it answered.
   */
  answerDialog(kind: Dialog['kind'], result: DialogResult): number
  /** Runs one of this plugin's actions, as part of whatever this context is doing. */
  run(action: string, args?: unknown): unknown
  /**
   * Adds an event to the simulator's log, such as `push.received`; the kind is put under the plugin's id
   * (`notifications.push.received`). Who caused it comes from the context: the panel, the CLI, the plugin's setup.
   */
  log(kind: string, summary: string, data?: unknown, options?: Pick<EventInput, 'level' | 'span'> & { maxString?: number }): void
}

/** What plugins draw in the system bars: the status bar's items, the home indicator. Later plugins' items win. */
export type StatusBarItems = {
  battery?: { level: number; charging: boolean; lowPower?: boolean }
  connection?: 'wifi' | 'cellular' | 'none'
  airplaneMode?: boolean
  /** iOS's home indicator: hidden when the app has it auto-hidden and it has faded out, or when forced off. */
  homeIndicator?: { hidden: boolean }
}

/** How a plugin changes the drawn screen. Every plugin's effects combine: filters in order, any one blocking input. */
export type ScreenEffect = {
  /** A CSS filter over the screen, such as `brightness(0.4)`. */
  filter?: string
  /** Covers the screen so presses never reach the app; they still reach `onPress`. */
  blockInput?: boolean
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
  /**
   * The level of the `<plugin>.state` event logged for each change to the state, or false for none. Default `debug`:
   * shown by `web-sim logs <plugin>`, hidden from the plain `web-sim logs`.
   */
  logState?: Level | false
  /** State keys whose changes are never logged, for values that change many times a second. */
  logIgnore?: string[]
  Panel?: ComponentType<PanelProps<S>>
  /** Named operations, run by the panel and by `web-sim run <plugin> <action> [json]`. */
  actions?: Record<string, (context: PluginContext<S>, args: unknown) => unknown>
  /** What the status bar shows for this plugin's state. */
  statusBar?: (state: S, sim: SimState) => StatusBarItems
  /** How the plugin's state changes the drawn screen (dims it, blanks it). */
  screen?: (state: S, sim: SimState) => ScreenEffect
  /** Runs on every press on the device's screen, in the app or on the system UI over it. */
  onPress?: (context: PluginContext<S>) => void
  /**
   * Drawn on the device's screen: over the app, under the system bars (status bar, home indicator, navigation bar)
   * and the system's dialogs. It fills the screen and takes no presses itself (`pointer-events: none`); what it
   * draws sets `pointer-events: auto` to take them. The on-screen keyboard is one.
   */
  Overlay?: ComponentType<OverlayProps<S>>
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
