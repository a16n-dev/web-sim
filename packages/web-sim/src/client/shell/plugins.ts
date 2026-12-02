import type { PluginContext, PluginState, ScreenEffect, ShellPlugin, StatusBarItems } from '../../plugin/types.ts'
import type { Dialog, DialogResult, PluginHost, SimState } from '../../runtime/index.ts'
import { APP, brief, type EventLog, type Origin, SYSTEM, USER } from './events.ts'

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
  private readonly answerDialog: (kind: Dialog['kind'], result: DialogResult, origin: Origin) => number
  readonly events: EventLog

  constructor(
    plugins: ShellPlugin[],
    slug: string,
    sim: () => SimState,
    answerDialog: (kind: Dialog['kind'], result: DialogResult, origin: Origin) => number,
    events: EventLog,
  ) {
    this.plugins = plugins
    this.events = events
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
      plugin.setup?.(this.context(plugin, SYSTEM))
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
      plugin.appStarted?.(this.context(plugin, SYSTEM))
    }
  }

  plugin(id: string): ShellPlugin | undefined {
    return this.plugins.find((plugin) => plugin.id === id)
  }

  get = (id: string): PluginState | undefined => this.states.get(id)

  /**
   * Changes a plugin's state. Without an origin the change is the app's: the app reaches this through the host, and
   * every entry point in the shell passes its own.
   */
  set = (id: string, patch: Record<string, unknown>, origin: Origin = APP): void => {
    const current = this.states.get(id)
    if (current === undefined) {
      throw new Error(`No plugin '${id}'. Loaded: ${this.plugins.map((plugin) => plugin.id).join(', ')}`)
    }
    const changed = Object.keys(patch).filter((key) => !Object.is(current[key], patch[key]))
    if (changed.length === 0) {
      return
    }
    // A copy made in this window: a patch from the app's window holds objects of its realm.
    const copy = structuredClone(patch)
    const next = { ...current, ...copy }
    this.logState(id, changed, copy, origin)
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
      plugin.onPress?.(this.context(plugin, USER))
    }
  }

  /** Listens to every plugin's state. */
  subscribeAll = (listener: () => void): (() => void) => {
    const removals = this.plugins.map((plugin) => this.subscribe(plugin.id, listener))
    return () => removals.forEach((remove) => remove())
  }

  /** Bumped on every change to any plugin's state, for `useSyncExternalStore`. */
  version = 0

  reset(id: string, origin: Origin = USER): void {
    const plugin = this.plugin(id)
    if (plugin !== undefined) {
      this.set(id, { ...plugin.initialState }, origin)
    }
  }

  /** A `<plugin>.state` event for the keys a change set, at the plugin's `logState` level (debug by default). */
  private logState(id: string, keys: string[], patch: Record<string, unknown>, origin: Origin): void {
    const level = this.plugin(id)?.logState ?? 'debug'
    if (level === false) {
      return
    }
    const ignored = new Set(this.plugin(id)?.logIgnore ?? [])
    const shown = keys.filter((key) => !ignored.has(key))
    if (shown.length === 0) {
      return
    }
    this.events.log({
      kind: `${id}.state`,
      level,
      actor: origin.actor,
      cause: origin.cause,
      summary: `${id}: ${shown.map((key) => `${key}=${brief(patch[key], 40)}`).join(' ')}`,
      data: Object.fromEntries(shown.map((key) => [key, patch[key]])),
    })
  }

  subscribe = (id: string, listener: () => void): (() => void) => {
    const listeners = this.listeners.get(id) ?? new Set()
    this.listeners.set(id, listeners)
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  emit = (id: string, event: string, payload: unknown, from: Side, origin: Origin = from === 'app' ? APP : SYSTEM): void => {
    const to: Side = from === 'app' ? 'shell' : 'app'
    this.events.log({
      kind: `${id}.event`,
      level: 'debug',
      actor: origin.actor,
      cause: origin.cause,
      summary: `${id}: ${event} (${from} → ${to})${payload === undefined ? '' : ` ${brief(payload)}`}`,
      data: { event, from, payload },
    })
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

  /**
   * Runs a plugin's action, as its panel or the CLI asks. The action gets a context of its own, so what it changes,
   * even after an `await`, is put down to whoever ran it and to this action's `<plugin>.action` event.
   */
  run(id: string, action: string, args?: unknown, origin: Origin = USER): unknown {
    const plugin = this.plugin(id)
    const run = plugin?.actions?.[action]
    if (plugin === undefined || run === undefined) {
      throw new Error(`No action '${action}' on plugin '${id}'. Actions: ${Object.keys(plugin?.actions ?? {}).join(', ') || 'none'}`)
    }
    const span = this.events.span('act')
    this.events.log({
      kind: `${id}.action`,
      actor: origin.actor,
      cause: origin.cause,
      span,
      summary: `${id}.${action}${args === undefined ? '' : ` ${brief(args)}`}`,
      data: { action, args },
    })
    const failed = (error: unknown) =>
      this.events.log({
        kind: `${id}.action.failed`,
        level: 'error',
        actor: origin.actor,
        cause: span,
        span,
        summary: `${id}.${action} failed: ${error instanceof Error ? error.message : String(error)}`,
        data: { action, error },
      })
    try {
      const result = run(this.context(plugin, { actor: origin.actor, cause: span }), args)
      if (result instanceof Promise) {
        result.catch(failed)
      }
      return result
    } catch (error) {
      failed(error)
      throw error
    }
  }

  /** A plugin's context, whose changes are put down to `origin`. */
  context<S extends PluginState>(plugin: ShellPlugin<S>, origin: Origin = SYSTEM): PluginContext<S> {
    return {
      state: () => this.states.get(plugin.id) as S,
      set: (patch) => this.set(plugin.id, patch, origin),
      subscribe: (listener) => this.subscribe(plugin.id, listener),
      emit: (event, payload) => this.emit(plugin.id, event, payload, 'shell', origin),
      on: (event, listener) => this.on(plugin.id, event, listener, 'shell'),
      listenerCount: (event) => this.listenerCount(plugin.id, event, 'app'),
      sim: this.sim,
      answerDialog: (kind, result) => this.answerDialog(kind, result, origin),
      run: (action, args) => this.run(plugin.id, action, args, origin),
      log: (kind, summary, data, options) =>
        this.events.log({
          kind: kind.startsWith(`${plugin.id}.`) ? kind : `${plugin.id}.${kind}`,
          summary,
          data,
          actor: origin.actor,
          cause: origin.cause,
          ...options,
        }),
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
