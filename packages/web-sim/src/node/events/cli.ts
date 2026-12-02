import { EVENTS_PATH } from './store.ts'
import { type Actor, type EventQuery, type Level, parseDuration, queryToParams, type SimEvent } from './shared.ts'

/** The options `web-sim logs` and `web-sim wait` share, as `parseArgs` gives them. */
export type LogOptions = {
  level?: string
  since?: string
  until?: string
  run?: string
  actor?: string
  span?: string
  where?: string[]
  text?: string
  limit?: string
  json?: boolean
  follow?: boolean
  kinds?: boolean
  clear?: boolean
  timeout?: string
}

class CliError extends Error {}

function query(kinds: string[], options: LogOptions, defaults: { level?: Level; limit?: number }): EventQuery {
  const run = options.run
  return {
    kind: kinds.length > 0 ? kinds.flatMap((kind) => kind.split(',')) : undefined,
    level: (options.level as Level | undefined) ?? defaults.level,
    actor: options.actor?.split(',') as Actor[] | undefined,
    run: run === undefined ? undefined : run === 'current' || run === 'previous' ? run : Number(run),
    span: options.span,
    since: options.since,
    until: options.until,
    text: options.text,
    where: options.where,
    limit: options.limit !== undefined ? Number(options.limit) : defaults.limit,
  }
}

async function request(base: string, path: string, init?: RequestInit): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${base}${EVENTS_PATH}${path}`, init)
  } catch {
    throw new CliError(`No web-sim dev server at ${base}. Start one with 'web-sim dev', or pass --port.`)
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string }
    throw new CliError(body.error ?? `${response.status} ${response.statusText}`)
  }
  return response
}

async function fetchEvents(base: string, eventQuery: EventQuery): Promise<SimEvent[]> {
  const response = await request(base, `?${queryToParams(eventQuery)}`)
  return ((await response.json()) as { events: SimEvent[] }).events
}

/**
 * Reads a stream of events: `onEvent` for each, `onLive` once the history is through. Resolves when the stream ends
 * or `signal` aborts.
 */
async function streamEvents(base: string, eventQuery: EventQuery, onEvent: (event: SimEvent) => void, onLive: () => void, signal: AbortSignal): Promise<void> {
  let response: Response
  try {
    response = await request(base, `/stream?${queryToParams(eventQuery)}`, { signal })
  } catch (error) {
    if (signal.aborted) {
      return
    }
    throw error
  }
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) {
        throw new CliError('The dev server stopped.')
      }
      buffer += value
      let end: number
      while ((end = buffer.indexOf('\n\n')) !== -1) {
        const message = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const lines = message.split('\n')
        const type = lines.find((line) => line.startsWith('event: '))?.slice(7) ?? 'message'
        const data = lines.filter((line) => line.startsWith('data: ')).map((line) => line.slice(6)).join('\n')
        if (type === 'live') {
          onLive()
        } else if (data !== '') {
          onEvent(JSON.parse(data) as SimEvent)
        }
      }
    }
  } catch (error) {
    if (signal.aborted) {
      return
    }
    throw error
  }
}

const color = process.stdout.isTTY && process.env.NO_COLOR === undefined
const paint = (code: string, text: string) => (color ? `\x1b[${code}m${text}\x1b[0m` : text)
const LEVEL_COLOR: Record<Level, string> = { debug: '2', info: '0', warn: '33', error: '31' }

function clock(time: number): string {
  const date = new Date(time)
  const pad = (value: number, size = 2) => String(value).padStart(size, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
}

/** One event as a line: time, kind, summary, and who caused it when that was not the app. */
export function formatEvent(event: SimEvent): string {
  if (event.kind === 'sim.launch') {
    return paint('36', `── run ${event.run} ${'─'.repeat(4)} ${clock(event.time)}  ${event.summary}`)
  }
  const actor = event.actor === 'app' ? '' : ` ${paint('35', `[${event.actor}]`)}`
  const line = `${paint('2', clock(event.time))}  ${event.kind.padEnd(20)} ${event.summary}`
  return event.level === 'info' ? `${line}${actor}` : `${paint(LEVEL_COLOR[event.level], line)}${actor}`
}

function print(event: SimEvent, json: boolean): void {
  console.log(json ? JSON.stringify(event) : formatEvent(event))
}

/**
 * `web-sim logs [kind...]`: the newest events, oldest first. Without a kind or a span, debug events are left out;
 * naming a kind (`web-sim logs battery`) or a span shows every level.
 */
export async function logsCommand(base: string, kinds: string[], options: LogOptions): Promise<void> {
  if (options.clear) {
    await request(base, '', { method: 'DELETE' })
    console.log('Cleared the event log.')
    return
  }
  if (options.kinds) {
    const response = await request(base, '/kinds')
    const { kinds: seen } = (await response.json()) as { kinds: { kind: string; count: number; last: number }[] }
    if (options.json) {
      console.log(JSON.stringify(seen, null, 2))
    } else {
      seen.forEach(({ kind, count, last }) => console.log(`${kind.padEnd(28)} ${String(count).padStart(6)}  last ${clock(last)}`))
    }
    return
  }
  const level: Level | undefined = kinds.length === 0 && options.span === undefined ? 'info' : undefined
  const eventQuery = query(kinds, options, { level, limit: 50 })
  const json = options.json ?? false
  if (!options.follow) {
    ;(await fetchEvents(base, eventQuery)).forEach((event) => print(event, json))
    return
  }
  const controller = new AbortController()
  process.once('SIGINT', () => controller.abort())
  await streamEvents(base, eventQuery, (event) => print(event, json), () => undefined, controller.signal)
}

/**
 * `web-sim wait <kind>`: blocks until a matching event arrives, prints it and exits 0, or exits 1 after the timeout
 * (default 10s). It also takes a match that came after the last CLI command that changed something, so
 * `web-sim run notifications push '{...}' && web-sim wait ui.banner.shown` holds even when the banner beat it.
 * `--since` overrides where it looks back to; `--since now` takes only new events.
 */
export async function waitCommand(base: string, kinds: string[], options: LogOptions): Promise<boolean> {
  if (kinds.length === 0) {
    throw new CliError('Usage: web-sim wait <kind> [--where path<op>value] [--timeout 10s]')
  }
  const timeout = options.timeout === undefined ? 10_000 : parseDuration(options.timeout)
  if (timeout === undefined) {
    throw new CliError(`'${options.timeout}' is not a duration such as 10s`)
  }
  let since = options.since
  if (since === undefined || since === 'now') {
    const [last] = await fetchEvents(base, { limit: 1 })
    const [command] = since === 'now' ? [] : await fetchEvents(base, { kind: ['cli.command'], level: 'info', limit: 1 })
    since = String(command !== undefined ? command.id : (last?.id ?? 0))
  }
  const eventQuery = { ...query(kinds, { ...options, since }, {}), limit: 1 }
  const controller = new AbortController()
  let found: SimEvent | undefined
  const timer = setTimeout(() => controller.abort(), timeout)
  process.once('SIGINT', () => controller.abort())
  await streamEvents(
    base,
    eventQuery,
    (event) => {
      found ??= event
      controller.abort()
    },
    () => undefined,
    controller.signal,
  )
  clearTimeout(timer)
  if (found === undefined) {
    console.error(`No ${kinds.join(' or ')} event${options.where === undefined ? '' : ` where ${options.where.join(' and ')}`} within ${options.timeout ?? '10s'}.`)
    return false
  }
  print(found, options.json ?? false)
  return true
}

export function isCliError(error: unknown): error is Error {
  return error instanceof CliError
}
