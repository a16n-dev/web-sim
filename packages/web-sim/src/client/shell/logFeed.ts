import type { SimEvent } from '../../node/events/shared.ts'

const HISTORY = 5000
const KEEP = 10_000
const NOTIFY_MS = 60

/**
 * The event log as the dev server keeps it, for the shell's drawer: the newest few thousand events, then each new one
 * as it is stored, over Server-Sent Events. It is the server's log rather than this tab's, so it has the server's ids
 * and runs, the CLI's commands and other tabs' events, and history from before this tab loaded. When the server
 * restarts the stream reconnects and sends its history again; events already here are skipped by id.
 */
export class LogFeed {
  events: SimEvent[] = []
  /** Bumped on every change, for `useSyncExternalStore`. */
  version = 0
  /** Whether the stream is connected. */
  connected = false
  private ids = new Set<number>()
  private listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private source: EventSource | null = null
  /** The newest run this tab launched, by the server's numbering. */
  private runs = new Map<string, number>()

  start(): void {
    if (this.source !== null) {
      return
    }
    const source = new EventSource(`${import.meta.env.BASE_URL}__web-sim/events/stream?limit=${HISTORY}`)
    this.source = source
    source.onmessage = (message) => this.add(JSON.parse(message.data as string) as SimEvent)
    source.addEventListener('live', () => {
      // History comes in time order and live events in the order stored; after a reconnect they meet here.
      this.events.sort((a, b) => a.time - b.time || a.id - b.id)
      this.setConnected(true)
    })
    source.onerror = () => this.setConnected(false)
  }

  private setConnected(connected: boolean): void {
    if (this.connected !== connected) {
      this.connected = connected
      this.changed()
    }
  }

  private add(event: SimEvent): void {
    if (this.ids.has(event.id)) {
      return
    }
    this.ids.add(event.id)
    this.events.push(event)
    if (event.kind === 'sim.launch') {
      this.runs.set(event.tab, Math.max(this.runs.get(event.tab) ?? 0, event.run))
    }
    if (this.events.length > KEEP) {
      const dropped = this.events.splice(0, this.events.length - KEEP)
      dropped.forEach((old) => this.ids.delete(old.id))
    }
    this.changed()
  }

  /** The newest run a tab launched, or the newest run of all when it has launched none the log still holds. */
  currentRun(tab: string): number {
    return this.runs.get(tab) ?? this.events.reduce((max, event) => Math.max(max, event.run), 0)
  }

  /** Empties the log on the server, and here. */
  async clear(): Promise<void> {
    await fetch(`${import.meta.env.BASE_URL}__web-sim/events`, { method: 'DELETE' })
    this.events = []
    this.ids.clear()
    this.runs.clear()
    this.changed()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getVersion = (): number => this.version

  private changed(): void {
    // Many events can arrive at once (history, a burst of state changes): one render for them all.
    this.timer ??= setTimeout(() => {
      this.timer = undefined
      this.version += 1
      this.listeners.forEach((listener) => listener())
    }, NOTIFY_MS)
  }
}

let feed: LogFeed | null = null

/** The shell's one feed, connected on first use. */
export function logFeed(): LogFeed {
  feed ??= new LogFeed()
  feed.start()
  return feed
}
