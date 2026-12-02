import type { Level } from '../../node/events/shared.ts'
import { getHost } from '../../runtime/index.ts'

/**
 * Puts the app's console output and uncaught errors in the simulator's event log, as `console.<method>` and
 * `app.error` events, so `web-sim logs console` shows what Chrome's DevTools would. The first module the app's frame
 * runs, so it sees the app's first line. The console still prints as before; DevTools skips this file's frames
 * (`sourcemapIgnoreList`), so each line still points at the app's own code.
 */

const LEVELS: Record<string, Level> = { debug: 'debug', log: 'info', info: 'info', warn: 'warn', error: 'error', trace: 'debug' }

let logging = false

function record(kind: string, level: Level, summary: string, data: unknown): void {
  // A console call made while logging (by the log itself) would loop.
  if (logging) {
    return
  }
  logging = true
  try {
    getHost().log?.({ kind, level, actor: 'app', summary, data, maxString: 4096 })
  } catch {
    // The shell is going away: the line still reaches the console.
  } finally {
    logging = false
  }
}

/** A value as the console would show it on one line. */
function show(value: unknown): string {
  if (typeof value === 'string') {
    return value
  }
  if (value instanceof Error || (typeof value === 'object' && value !== null && 'stack' in value && 'message' in value)) {
    const error = value as Error
    return `${error.name}: ${error.message}`
  }
  if (typeof value === 'function') {
    return `ƒ ${value.name || 'anonymous'}()`
  }
  if (typeof value === 'object' && value !== null) {
    try {
      const text = JSON.stringify(value)
      return text.length > 200 ? `${text.slice(0, 199)}…` : text
    } catch {
      return Object.prototype.toString.call(value)
    }
  }
  return String(value)
}

/** The arguments as one line, with the console's `%s %d %i %f %o %O %c` substitutions in a leading string. */
export function formatArgs(args: unknown[]): string {
  const rest = [...args]
  let head = ''
  if (typeof rest[0] === 'string' && rest[0].includes('%')) {
    const format = rest.shift() as string
    head = format.replace(/%[sdifoOc%]/g, (token) => {
      if (token === '%%') {
        return '%'
      }
      if (rest.length === 0) {
        return token
      }
      const value = rest.shift()
      switch (token) {
        case '%c':
          return ''
        case '%d':
        case '%i':
          return String(Math.trunc(Number(value)))
        case '%f':
          return String(Number(value))
        default:
          return show(value)
      }
    })
  }
  const text = [head, ...rest.map(show)].filter((part, index) => index > 0 || part !== '').join(' ')
  return text.length > 1000 ? `${text.slice(0, 999)}…` : text
}

for (const method of Object.keys(LEVELS) as (keyof Console)[]) {
  const original = console[method] as (...args: unknown[]) => void
  if (typeof original !== 'function') {
    continue
  }
  console[method] = function (this: Console, ...args: unknown[]) {
    const data: Record<string, unknown> = { args }
    if (method === 'trace' || method === 'error') {
      data.stack = new Error().stack?.split('\n').slice(2).join('\n')
    }
    record(`console.${method}`, LEVELS[method], formatArgs(args), data)
    return original.apply(this, args)
  } as never
}

window.addEventListener('error', (event) => {
  const error = event.error as Error | undefined
  record('app.error', 'error', `Uncaught ${error?.name ?? 'Error'}: ${error?.message ?? event.message}`, {
    message: error?.message ?? event.message,
    stack: error?.stack,
    source: event.filename,
    line: event.lineno,
    column: event.colno,
  })
})

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason as unknown
  record('app.error', 'error', `Unhandled rejection: ${show(reason)}`, { reason, stack: (reason as Error | undefined)?.stack })
})

/** An error the app's error boundary or its start caught, which never reaches `window.onerror`. */
export function reportCrash(error: unknown, componentStack?: string): void {
  record('app.error', 'error', `App crashed: ${show(error)}`, { error, componentStack })
}
