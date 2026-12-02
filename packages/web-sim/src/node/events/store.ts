import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin } from 'vite'
import { compileQuery, type EventInput, type EventQuery, queryFromParams, type SimEvent } from './shared.ts'

export const EVENTS_PATH = '/__web-sim/events'

const RING_SIZE = 50_000
const ROTATE_BYTES = 20 * 1024 * 1024
const DEFAULT_LIMIT = 200

/** An event as a shell tab sends it: no id yet, and the tab's own run number. */
type TabEvent = Omit<SimEvent, 'id'> & { seq?: number }

type Subscriber = (event: SimEvent) => void

/**
 * The dev server's event log: every tab's events and the server's own, in one order, with global ids and run
 * numbers. Kept in memory for queries and appended to `events.jsonl` in its directory (one per dev server), so
 * `web-sim logs` still answers after the tab or the server has gone. At 20 MB the file is rotated, keeping one older
 * file.
 */
export class EventStore {
  readonly dir: string
  private readonly file: string
  private readonly previousFile: string
  private ring: SimEvent[] = []
  private nextId = 1
  private size = 0
  /** The newest run, across tabs. */
  lastRun = 0
  /** Each tab's run number to the global one, by `<tab>:<run>`. */
  private runs = new Map<string, number>()
  private subscribers = new Set<Subscriber>()

  constructor(dir: string) {
    this.dir = dir
    this.file = path.join(dir, 'events.jsonl')
    this.previousFile = path.join(dir, 'events.1.jsonl')
    this.load()
  }

  /** The tail of the files on disk, as much as fits the ring. */
  private load(): void {
    const lines: string[] = []
    for (const file of [this.previousFile, this.file]) {
      if (existsSync(file)) {
        lines.push(...readFileSync(file, 'utf8').split('\n'))
      }
    }
    this.size = existsSync(this.file) ? statSync(this.file).size : 0
    for (const line of lines.slice(-RING_SIZE * 2)) {
      if (line.trim() === '') {
        continue
      }
      try {
        this.ring.push(JSON.parse(line) as SimEvent)
      } catch {
        // A line cut short when the server stopped mid-write.
      }
    }
    this.ring = this.ring.slice(-RING_SIZE)
    const last = this.ring.at(-1)
    if (last !== undefined) {
      this.nextId = last.id + 1
      this.lastRun = this.ring.reduce((max, event) => Math.max(max, event.run), 0)
    }
  }

  /** An event from the dev server itself, in the newest run. */
  add(input: EventInput & { time?: number }): SimEvent {
    const event: SimEvent = {
      id: 0,
      time: input.time ?? Date.now(),
      run: this.lastRun,
      tab: '',
      kind: input.kind,
      level: input.level ?? 'info',
      actor: input.actor ?? 'system',
      summary: input.summary,
    }
    if (input.data !== undefined) {
      event.data = input.data
    }
    if (input.span !== undefined) {
      event.span = input.span
    }
    if (input.cause !== undefined) {
      event.cause = input.cause
    }
    this.append([event])
    return event
  }

  /** A batch from a shell tab: its runs mapped to global ones, a new run at each of its launches. */
  addFromTab(tab: string, batch: TabEvent[]): void {
    const events = batch.map(({ seq: _, ...event }): SimEvent => {
      const key = `${tab}:${event.run}`
      let run = this.runs.get(key)
      if (run === undefined) {
        // A tab's run 0 is what it did before the app first launched: it belongs to the newest run so far.
        run = event.run === 0 ? this.lastRun : ++this.lastRun
        this.runs.set(key, run)
      }
      return { ...event, id: 0, tab, run }
    })
    this.append(events)
  }

  private append(events: SimEvent[]): void {
    if (events.length === 0) {
      return
    }
    for (const event of events) {
      event.id = this.nextId++
    }
    this.ring.push(...events)
    if (this.ring.length > RING_SIZE) {
      this.ring.splice(0, this.ring.length - RING_SIZE)
    }
    const text = events.map((event) => `${JSON.stringify(event)}\n`).join('')
    try {
      if (this.size + text.length > ROTATE_BYTES && existsSync(this.file)) {
        renameSync(this.file, this.previousFile)
        this.size = 0
      }
      mkdirSync(this.dir, { recursive: true })
      appendFileSync(this.file, text)
      this.size += Buffer.byteLength(text)
    } catch (error) {
      console.warn(`\x1b[33mweb-sim\x1b[0m could not write the event log: ${error instanceof Error ? error.message : String(error)}`)
    }
    for (const event of events) {
      this.subscribers.forEach((subscriber) => subscriber(event))
    }
  }

  /**
   * A test for one event that also knows the whole log: `run` against the newest run as it is when asked, and `span`
   * growing as events it caused arrive, so the same matcher serves history and then live events.
   */
  matcher(query: EventQuery): (event: SimEvent) => boolean {
    const test = compileQuery(query)
    const spans = query.span === undefined ? null : new Set([query.span])
    return (event) => {
      if (spans !== null) {
        if (!(event.span !== undefined && spans.has(event.span)) && !(event.cause !== undefined && spans.has(event.cause))) {
          return false
        }
        if (event.span !== undefined) {
          spans.add(event.span)
        }
      }
      if (query.run !== undefined) {
        const run = query.run === 'current' ? this.lastRun : query.run === 'previous' ? this.lastRun - 1 : query.run
        if (event.run !== run) {
          return false
        }
      }
      return test(event)
    }
  }

  /** The newest `limit` events that match, oldest first. */
  query(query: EventQuery, matches = this.matcher(query)): SimEvent[] {
    // In time order: a tab's events reach the server up to a batch later than the server's own.
    const found = this.ring.filter(matches).sort((a, b) => a.time - b.time || a.id - b.id)
    const limit = query.limit ?? DEFAULT_LIMIT
    return limit > 0 ? found.slice(-limit) : found
  }

  subscribe(subscriber: Subscriber): () => void {
    this.subscribers.add(subscriber)
    return () => this.subscribers.delete(subscriber)
  }

  /** Each kind seen, with how many and when it was last seen. */
  kinds(): { kind: string; count: number; last: number }[] {
    const kinds = new Map<string, { kind: string; count: number; last: number }>()
    for (const event of this.ring) {
      const entry = kinds.get(event.kind) ?? { kind: event.kind, count: 0, last: 0 }
      entry.count += 1
      entry.last = event.time
      kinds.set(event.kind, entry)
    }
    return [...kinds.values()].sort((a, b) => a.kind.localeCompare(b.kind))
  }

  /** Empties the log, on disk too. Ids keep counting, so a reader following by id never goes back. */
  clear(): void {
    this.ring = []
    rmSync(this.file, { force: true })
    rmSync(this.previousFile, { force: true })
    this.size = 0
  }
}

/**
 * The event log's half of the dev server: takes the tabs' batches over Vite's websocket, and answers
 *
 * - `GET /__web-sim/events?<query>`: matching events as JSON, oldest first.
 * - `GET /__web-sim/events/stream?<query>`: Server-Sent Events, the matching history and then each new match.
 * - `GET /__web-sim/events/kinds`: the kinds seen, with counts.
 * - `DELETE /__web-sim/events`: clears the log.
 *
 * The query parameters are `EventQuery`'s fields; lists repeat or take commas (`kind=network,console`).
 */
export function eventsChannel(store: EventStore): Plugin {
  return {
    name: 'web-sim:events',
    configureServer(server) {
      server.ws.on('web-sim:events', (data: { tab: string; events: TabEvent[] }) => {
        if (typeof data?.tab === 'string' && Array.isArray(data.events)) {
          store.addFromTab(data.tab, data.events)
        }
      })
      server.middlewares.use(EVENTS_PATH, (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        try {
          if (req.method === 'DELETE' && url.pathname === '/') {
            store.clear()
            json(res, 200, { ok: true })
          } else if (req.method !== 'GET') {
            json(res, 405, { ok: false, error: 'GET or DELETE' })
          } else if (url.pathname === '/') {
            json(res, 200, { ok: true, run: store.lastRun, events: store.query(queryFromParams(url.searchParams)) })
          } else if (url.pathname === '/kinds') {
            json(res, 200, { ok: true, kinds: store.kinds() })
          } else if (url.pathname === '/stream') {
            stream(store, queryFromParams(url.searchParams), req, res)
          } else {
            json(res, 404, { ok: false, error: `No ${EVENTS_PATH}${url.pathname}` })
          }
        } catch (error) {
          json(res, 400, { ok: false, error: error instanceof Error ? error.message : String(error) })
        }
      })
    },
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify(body))
}

function stream(store: EventStore, query: EventQuery, req: IncomingMessage, res: ServerResponse): void {
  const matches = store.matcher(query)
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' })
  const send = (event: SimEvent) => res.write(`id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`)
  store.query(query, matches).forEach(send)
  // Tells the reader the history is done, so `wait` and `--follow` know what is live.
  res.write('event: live\ndata: {}\n\n')
  const unsubscribe = store.subscribe((event) => {
    if (matches(event)) {
      send(event)
    }
  })
  const keepAlive = setInterval(() => res.write(': keep-alive\n\n'), 15_000)
  req.on('close', () => {
    unsubscribe()
    clearInterval(keepAlive)
  })
}
