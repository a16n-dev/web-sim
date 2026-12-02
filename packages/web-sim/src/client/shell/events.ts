import type { Actor, EventInput, SimEvent } from '../../node/events/shared.ts'

/** Who caused a change, and the command or action it is part of. Passed down from each entry point. */
export type Origin = { actor: Actor; cause?: string }

export const APP: Origin = { actor: 'app' }
export const USER: Origin = { actor: 'user' }
export const SYSTEM: Origin = { actor: 'system' }

/** An event as the shell knows it, before the dev server gives it an id and a global run. */
export type ShellEvent = Omit<SimEvent, 'id'> & { seq: number }

export type LogInput = EventInput & {
  /** Strings longer than this are replaced by a marker such as `<string 34 KB>`. Default 1 KB. */
  maxString?: number
}

const RING_SIZE = 5000
const FLUSH_MS = 100
const TAB_KEY = 'web-sim:tab'
const RUN_KEY = 'web-sim:tab-run'

/**
 * The shell's half of the event log: stamps each event with its time, run and tab, keeps the newest few thousand for
 * the shell's own UI, and sends them to the dev server in batches over Vite's websocket. The server keeps the log
 * that the CLI reads.
 */
export class EventLog {
  readonly tab: string
  /** This tab's run, bumped at each app launch or reload. The server maps it to a global run number. */
  run = 0
  private seq = 0
  private spans = 0
  private ring: ShellEvent[] = []
  private pending: ShellEvent[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  private listeners = new Set<(event: ShellEvent) => void>()

  constructor() {
    this.tab = tabId()
    this.run = storedRun()
  }

  log = (input: LogInput): ShellEvent => {
    const event: ShellEvent = {
      seq: ++this.seq,
      time: Date.now(),
      run: this.run,
      tab: this.tab,
      kind: input.kind,
      level: input.level ?? 'info',
      actor: input.actor ?? 'app',
      summary: input.summary,
    }
    if (input.data !== undefined) {
      event.data = toJson(input.data, input.maxString ?? 1024)
    }
    if (input.span !== undefined) {
      event.span = input.span
    }
    if (input.cause !== undefined) {
      event.cause = input.cause
    }
    this.ring.push(event)
    if (this.ring.length > RING_SIZE) {
      this.ring.splice(0, this.ring.length - RING_SIZE)
    }
    this.pending.push(event)
    this.timer ??= setTimeout(this.flush, FLUSH_MS)
    this.listeners.forEach((listener) => listener(event))
    return event
  }

  /** A span id unique across tabs and reloads, such as `act-k3f9-12`. */
  span(prefix: string): string {
    return `${prefix}-${this.tab}-${++this.spans}`
  }

  /** A new run. The count is kept across reloads of the tab, so a reloaded shell's runs never repeat its last ones. */
  startRun(): void {
    this.run += 1
    try {
      sessionStorage.setItem(RUN_KEY, String(this.run))
    } catch {
      // Storage blocked: runs may repeat after a reload.
    }
  }

  recent(): readonly ShellEvent[] {
    return this.ring
  }

  subscribe(listener: (event: ShellEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Sends what is waiting now, as the page unloads. */
  flush = (): void => {
    clearTimeout(this.timer)
    this.timer = undefined
    if (this.pending.length === 0) {
      return
    }
    const events = this.pending
    this.pending = []
    // Vite's client holds messages while its socket reconnects.
    import.meta.hot?.send('web-sim:events', { tab: this.tab, events })
  }
}

/** This tab's id: kept across reloads of the tab, new for each tab. */
function tabId(): string {
  try {
    const stored = sessionStorage.getItem(TAB_KEY)
    if (stored !== null) {
      return stored
    }
    const id = Math.random().toString(36).slice(2, 6)
    sessionStorage.setItem(TAB_KEY, id)
    return id
  } catch {
    return Math.random().toString(36).slice(2, 6)
  }
}

function storedRun(): number {
  try {
    return Number(sessionStorage.getItem(RUN_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

function kb(length: number): string {
  return length >= 1024 ? `${Math.round(length / 1024)} KB` : `${length} chars`
}

/**
 * A copy of any value as plain JSON, safe to send and store: strings over `maxString` become a marker, long arrays and
 * objects are cut with a note of how many were left out, cycles and deep nesting stop, and what JSON has no form
 * for (functions, errors, DOM nodes, maps) gets a readable stand-in. Works on values from the app's window too, so it
 * checks types by their tag rather than `instanceof`.
 */
export function toJson(value: unknown, maxString = 1024): unknown {
  const seen = new WeakSet<object>()
  const walk = (current: unknown, depth: number): unknown => {
    switch (typeof current) {
      case 'string':
        return current.length > maxString ? `<string ${kb(current.length)}>` : current
      case 'number':
        return Number.isFinite(current) ? current : String(current)
      case 'boolean':
        return current
      case 'undefined':
        return '<undefined>'
      case 'bigint':
        return `${current}n`
      case 'symbol':
        return current.toString()
      case 'function':
        return `<function ${current.name || 'anonymous'}>`
    }
    if (current === null) {
      return null
    }
    const object = current as object
    if (seen.has(object)) {
      return '<circular>'
    }
    const tag = Object.prototype.toString.call(object).slice(8, -1)
    if (tag === 'Error' || (typeof (object as Error).stack === 'string' && typeof (object as Error).message === 'string')) {
      const error = object as Error
      return { name: error.name, message: error.message, stack: error.stack }
    }
    if (tag === 'Date') {
      return (object as Date).toISOString()
    }
    if (tag === 'RegExp') {
      return String(object)
    }
    if (typeof (object as Node).nodeType === 'number' && typeof (object as Node).nodeName === 'string') {
      return `<${(object as Node).nodeName.toLowerCase()}>`
    }
    if (depth >= 6) {
      return Array.isArray(object) ? `<array ${object.length}>` : `<${tag}>`
    }
    seen.add(object)
    try {
      if (tag === 'Map') {
        return walk(Object.fromEntries([...(object as Map<unknown, unknown>)].map(([key, item]) => [String(key), item])), depth)
      }
      if (tag === 'Set') {
        return walk([...(object as Set<unknown>)], depth)
      }
      if (Array.isArray(object)) {
        const items = object.slice(0, 100).map((item) => walk(item, depth + 1))
        return object.length > 100 ? [...items, `<${object.length - 100} more>`] : items
      }
      if (ArrayBuffer.isView(object) || tag === 'ArrayBuffer' || tag === 'Blob' || tag === 'File') {
        const size = (object as { byteLength?: number; size?: number }).byteLength ?? (object as { size?: number }).size ?? 0
        return `<${tag} ${size} bytes>`
      }
      const entries = Object.entries(object)
      const result: Record<string, unknown> = {}
      for (const [key, item] of entries.slice(0, 100)) {
        result[key] = walk(item, depth + 1)
      }
      if (entries.length > 100) {
        result['…'] = `<${entries.length - 100} more keys>`
      }
      return result
    } catch {
      return `<${tag}>`
    } finally {
      seen.delete(object)
    }
  }
  return walk(value, 0)
}

/** A short, readable form of a value for a summary line: strings as they are, the rest as compact JSON, cut at `max`. */
export function brief(value: unknown, max = 60): string {
  const text = typeof value === 'string' ? value : JSON.stringify(toJson(value, max)) ?? String(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
