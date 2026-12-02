/**
 * The event log's types and its one filter, shared by the shell (which produces events), the dev server (which keeps
 * them and answers queries) and the CLI. Plain functions only: the shell's bundle and Node both load this file.
 */

export type Level = 'debug' | 'info' | 'warn' | 'error'

/**
 * Who caused an event: the app's code, the person at the panel or the device, a CLI command or script, or the
 * simulator itself (timers, a plugin's setup, a new run).
 */
export type Actor = 'app' | 'user' | 'cli' | 'system'

export const LEVELS: readonly Level[] = ['debug', 'info', 'warn', 'error']
export const ACTORS: readonly Actor[] = ['app', 'user', 'cli', 'system']

/** One thing that happened in the simulator. */
export type SimEvent = {
  /** Global and increasing; the dev server assigns it. */
  id: number
  /** Milliseconds since the epoch, on the computer's clock. */
  time: number
  /** Which app launch or reload; the dev server numbers them across tabs. */
  run: number
  /** The shell tab it came from; empty for the dev server's own events (`cli.*`). */
  tab: string
  /** Dotted and source-first: `network.response`, `sim.orientation`, `console.warn`, `battery.state`. */
  kind: string
  level: Level
  actor: Actor
  /** One readable line. */
  summary: string
  data?: unknown
  /** Ties related events: a request, a dialog, a notification, a command or action and what it did. */
  span?: string
  /** The span of the command or action that led to this event. */
  cause?: string
}

/** What a producer gives the log; the rest is stamped on. */
export type EventInput = {
  kind: string
  summary: string
  level?: Level
  actor?: Actor
  data?: unknown
  span?: string
  cause?: string
}

/** The one filter shape, used by the HTTP endpoints and the CLI. */
export type EventQuery = {
  /** Kind globs: `network` (that kind and `network.*`), `ui.dialog.*`, `*.state`. */
  kind?: string[]
  /** The lowest level shown. */
  level?: Level
  actor?: Actor[]
  run?: number | 'current' | 'previous'
  /** A span, and every event it caused, and those events' effects in turn. */
  span?: string
  /** An event id, epoch milliseconds, a duration back from now (`30s`, `5m`, `2h`), or `now`. */
  since?: number | string
  until?: number | string
  /** Text in the summary or the data, any case. */
  text?: string
  /** `status>=400`, `url~/api`, `data.method=POST`: a path into the event (or its data), an operator, a value. */
  where?: string[]
  /** The newest this many, oldest first. */
  limit?: number
}

const TOP_LEVEL = new Set(['id', 'time', 'run', 'tab', 'kind', 'level', 'actor', 'summary', 'span', 'cause'])

export function levelAtLeast(level: Level, minimum: Level): boolean {
  return LEVELS.indexOf(level) >= LEVELS.indexOf(minimum)
}

/** Whether a kind matches a glob: `network` matches `network` and `network.response`; `*` matches within a dotted kind. */
export function kindMatches(kind: string, glob: string): boolean {
  if (!glob.includes('*')) {
    return kind === glob || kind.startsWith(`${glob}.`)
  }
  const pattern = glob.split('*').map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp(`^${pattern}$`).test(kind)
}

/** `500ms`, `30s`, `5m`, `2h`, `1d` in milliseconds, or undefined when it is not a duration. */
export function parseDuration(text: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/.exec(text.trim())
  if (match === null) {
    return undefined
  }
  const unit = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as 'ms' | 's' | 'm' | 'h' | 'd']
  return Number(match[1]) * unit
}

/**
 * A bound on time or id: a number under 10^12 is an event id, a larger one epoch ms; a string is a duration back from
 * `now`, or a number.
 */
export function parseBound(bound: number | string, now: number): { id: number } | { time: number } {
  if (bound === 'now') {
    return { time: now }
  }
  if (typeof bound === 'string') {
    const duration = parseDuration(bound)
    if (duration !== undefined) {
      return { time: now - duration }
    }
    const number = Number(bound)
    if (bound.trim() === '' || Number.isNaN(number)) {
      throw new Error(`'${bound}' is not an event id, a time or a duration such as 5m`)
    }
    bound = number
  }
  return bound < 1e12 ? { id: bound } : { time: bound }
}

type Where = { path: string[]; op: '=' | '!=' | '>' | '>=' | '<' | '<=' | '~'; value: string }

export function parseWhere(text: string): Where {
  const match = /^([\w.$-]+)\s*(>=|<=|!=|=|>|<|~)\s*(.*)$/.exec(text.trim())
  if (match === null) {
    throw new Error(`'${text}' is not path<op>value; the operators are = != > >= < <= ~`)
  }
  const segments = match[1].split('.')
  const path = segments[0] === 'data' ? segments : TOP_LEVEL.has(segments[0]) ? segments : ['data', ...segments]
  return { path, op: match[2] as Where['op'], value: match[3] }
}

function resolve(event: SimEvent, path: string[]): unknown {
  let value: unknown = event
  for (const segment of path) {
    if (value === null || typeof value !== 'object') {
      return undefined
    }
    value = (value as Record<string, unknown>)[segment]
  }
  return value
}

function compare(actual: unknown, where: Where): boolean {
  if (actual === undefined) {
    return where.op === '!='
  }
  const text = typeof actual === 'string' ? actual : JSON.stringify(actual)
  if (where.op === '~') {
    return text.toLowerCase().includes(where.value.toLowerCase())
  }
  const a = Number(actual)
  const b = Number(where.value)
  const numeric = typeof actual !== 'boolean' && text.trim() !== '' && where.value.trim() !== '' && !Number.isNaN(a) && !Number.isNaN(b)
  switch (where.op) {
    case '=':
      return numeric ? a === b : text === where.value
    case '!=':
      return numeric ? a !== b : text !== where.value
    case '>':
      return numeric ? a > b : text > where.value
    case '>=':
      return numeric ? a >= b : text >= where.value
    case '<':
      return numeric ? a < b : text < where.value
    case '<=':
      return numeric ? a <= b : text <= where.value
  }
}

/** The parts of a query that test one event on its own (not `span`, `run` or `limit`, which need the whole log). */
export type CompiledQuery = (event: SimEvent) => boolean

export function compileQuery(query: EventQuery, now = Date.now()): CompiledQuery {
  const since = query.since === undefined ? undefined : parseBound(query.since, now)
  const until = query.until === undefined ? undefined : parseBound(query.until, now)
  const where = (query.where ?? []).map(parseWhere)
  const text = query.text?.toLowerCase()
  return (event) => {
    if (query.kind !== undefined && query.kind.length > 0 && !query.kind.some((glob) => kindMatches(event.kind, glob))) {
      return false
    }
    if (query.level !== undefined && !levelAtLeast(event.level, query.level)) {
      return false
    }
    if (query.actor !== undefined && query.actor.length > 0 && !query.actor.includes(event.actor)) {
      return false
    }
    if (since !== undefined && ('id' in since ? event.id <= since.id : event.time < since.time)) {
      return false
    }
    if (until !== undefined && ('id' in until ? event.id > until.id : event.time > until.time)) {
      return false
    }
    if (text !== undefined && !event.summary.toLowerCase().includes(text) && !JSON.stringify(event.data ?? '').toLowerCase().includes(text)) {
      return false
    }
    return where.every((condition) => compare(resolve(event, condition.path), condition))
  }
}

/** A query as URL parameters, for the HTTP endpoints; `queryFromParams` reads it back. */
export function queryToParams(query: EventQuery): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, String(item)))
    } else if (value !== undefined) {
      params.set(key, String(value))
    }
  }
  return params
}

export function queryFromParams(params: URLSearchParams): EventQuery {
  const list = (key: string) => (params.has(key) ? params.getAll(key).flatMap((value) => (key === 'where' ? [value] : value.split(','))).filter(Boolean) : undefined)
  const level = params.get('level') ?? undefined
  if (level !== undefined && !LEVELS.includes(level as Level)) {
    throw new Error(`No level '${level}'. Levels: ${LEVELS.join(', ')}`)
  }
  const actor = list('actor')
  const unknownActor = actor?.find((value) => !ACTORS.includes(value as Actor))
  if (unknownActor !== undefined) {
    throw new Error(`No actor '${unknownActor}'. Actors: ${ACTORS.join(', ')}`)
  }
  const run = params.get('run') ?? undefined
  const limit = params.get('limit') ?? undefined
  return {
    kind: list('kind'),
    level: level as Level | undefined,
    actor: actor as Actor[] | undefined,
    run: run === undefined ? undefined : run === 'current' || run === 'previous' ? run : Number(run),
    span: params.get('span') ?? undefined,
    since: params.get('since') ?? undefined,
    until: params.get('until') ?? undefined,
    text: params.get('text') ?? undefined,
    where: list('where'),
    limit: limit === undefined ? undefined : Number(limit),
  }
}
