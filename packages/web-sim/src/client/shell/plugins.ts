import type { PluginContext, PluginState, ScreenEffect, ShellPlugin, StatusBarItems } from '../../plugin/types.ts'
import type { Dialog, DialogResult, PluginHost, SimState } from '../../runtime/index.ts'

type Side = 'app' | 'shell'

/**
 * The plugins' state, kept by the shell. Panels, overrides in the app and the CLI all read and change it here, so
 * whichever changes it, the others see the change.
 */
export class PluginStore implements PluginHost {
  readonly plugins: ShellPlugin[]
  private states = new Map<string, PluginState>()
  private listeners = new Map<string, Set<() => void>>()
  private eventListeners = new Map<string, Set<(payload: unknown) => void>>()
  private readonly slug: string
  private readonly sim: () => SimState
  private readonly answerDialog: (kind: Dialog['kind'], result: DialogResult) => number

  constructor(plugins: ShellPlugin[], slug: string, sim: () => SimState, answerDialog: (kind: Dialog['kind'], result: DialogResult) => number) {
    this.plugins = plugins
    this.slug = slug
    this.sim = sim
    this.answerDialog = answerDialog
    for (const plugin of plugins) {
      const stored = plugin.persist === false ? null : read(this.key(plugin.id))
      // Stored state over the initial state, so fields a newer plugin adds get their defaults.
      this.states.set(plugin.id, { ...plugin.initialState, ...stored })
    }
  }

  /** Runs each plugin's `setup`, once the host is in place on the window for the plugins to reach. */
  start(): void {
    for (const plugin of this.plugins) {
      plugin.setup?.(this.context(plugin))
    }
  }

  /** A new app run: the last run's listeners on the app's side are gone with its window. */
  startRun(): void {
    for (const key of [...this.eventListeners.keys()]) {
      if (key.endsWith('\0app')) {
        this.eventListeners.delete(key)
      }
    }
    for (const plugin of this.plugins) {
      plugin.appStarted?.(this.context(plugin))
    }
  }

  plugin(id: string): ShellPlugin | undefined {
    return this.plugins.find((plugin) => plugin.id === id)
  }

  get = (id: string): PluginState | undefined => this.states.get(id)

  set = (id: string, patch: Record<string, unknown>): void => {
    const current = this.states.get(id)
    if (current === undefined) {
      throw new Error(`No plugin '${id}'. Loaded: ${this.plugins.map((plugin) => plugin.id).join(', ')}`)
    }
    if (Object.entries(patch).every(([key, value]) => Object.is(current[key], value))) {
      return
    }
    // A copy made in this window: a patch from the app's window holds objects of its realm.
    const next = { ...current, ...structuredClone(patch) }
    this.states.set(id, next)
    if (this.plugin(id)?.persist !== false) {
      write(this.key(id), next)
    }
    this.version += 1
    this.listeners.get(id)?.forEach((listener) => listener())
  }

  /** Every plugin's status bar items, merged; a new object only when a plugin's state changes. */
  statusBarItems(sim: SimState): StatusBarItems {
    return Object.assign({}, ...this.plugins.map((plugin) => plugin.statusBar?.(this.states.get(plugin.id)!, sim) ?? {})) as StatusBarItems
  }

  /** Every plugin's screen effect, combined: filters in plugin order, input blocked if any plugin blocks it. */
  screenEffect(sim: SimState): ScreenEffect {
    const effects = this.plugins.map((plugin) => plugin.screen?.(this.states.get(plugin.id)!, sim) ?? {})
    const filter = effects.map((effect) => effect.filter).filter(Boolean).join(' ')
    return { filter: filter === '' ? undefined : filter, blockInput: effects.some((effect) => effect.blockInput === true) }
  }

  /** Whether any plugin listens to presses on the screen. */
  get hearsPresses(): boolean {
    return this.plugins.some((plugin) => plugin.onPress !== undefined)
  }

  /** A press on the device's screen, passed to each plugin's `onPress`. */
  press = (): void => {
    for (const plugin of this.plugins) {
      plugin.onPress?.(this.context(plugin))
    }
  }

  /** Listens to every plugin's state. */
  subscribeAll = (listener: () => void): (() => void) => {
    const removals = this.plugins.map((plugin) => this.subscribe(plugin.id, listener))
    return () => removals.forEach((remove) => remove())
  }

  /** Bumped on every change to any plugin's state, for `useSyncExternalStore`. */
  version = 0

  reset(id: string): void {
    const plugin = this.plugin(id)
    if (plugin !== undefined) {
      this.set(id, { ...plugin.initialState })
    }
  }

  subscribe = (id: string, listener: () => void): (() => void) => {
    const listeners = this.listeners.get(id) ?? new Set()
    this.listeners.set(id, listeners)
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  emit = (id: string, event: string, payload: unknown, from: Side): void => {
    const to: Side = from === 'app' ? 'shell' : 'app'
    this.eventListeners.get(`${id}\0${event}\0${to}`)?.forEach((listener) => listener(payload))
  }

  on = (id: string, event: string, listener: (payload: unknown) => void, side: Side): (() => void) => {
    const key = `${id}\0${event}\0${side}`
    const listeners = this.eventListeners.get(key) ?? new Set()
    this.eventListeners.set(key, listeners)
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  listenerCount = (id: string, event: string, side: Side): number => this.eventListeners.get(`${id}\0${event}\0${side}`)?.size ?? 0

  /** Runs a plugin's action, as its panel or the CLI asks. */
  run(id: string, action: string, args?: unknown): unknown {
    const plugin = this.plugin(id)
    const run = plugin?.actions?.[action]
    if (plugin === undefined || run === undefined) {
      throw new Error(`No action '${action}' on plugin '${id}'. Actions: ${Object.keys(plugin?.actions ?? {}).join(', ') || 'none'}`)
    }
    return run(this.context(plugin), args)
  }

  context<S extends PluginState>(plugin: ShellPlugin<S>): PluginContext<S> {
    return {
      state: () => this.states.get(plugin.id) as S,
      set: (patch) => this.set(plugin.id, patch),
      subscribe: (listener) => this.subscribe(plugin.id, listener),
      emit: (event, payload) => this.emit(plugin.id, event, payload, 'shell'),
      on: (event, listener) => this.on(plugin.id, event, listener, 'shell'),
      listenerCount: (event) => this.listenerCount(plugin.id, event, 'app'),
      sim: this.sim,
      answerDialog: this.answerDialog,
    }
  }

  private key(id: string): string {
    return `web-sim:plugin:${this.slug}:${id}`
  }
}

function read(key: string): PluginState | null {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? null : (JSON.parse(raw) as PluginState)
  } catch {
    return null
  }
}

function write(key: string, value: PluginState): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage blocked: kept until the tab closes.
  }
}
