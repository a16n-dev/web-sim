import { plugin } from 'web-sim/runtime'
import { INITIAL_NETWORK, type NetworkState, online } from './state.ts'

/**
 * The app's requests obey the network panel: offline, they fail as React Native's do (`TypeError: Network request
 * failed`); with latency, they wait first. The dev server's own requests are left alone.
 *
 * Each request is logged: `network.request` (debug), then `network.response` (a warning from 400 up) or
 * `network.failed`, all with the request's span. Credentials in headers are always redacted; bodies are kept only
 * with the panel's "Log bodies" (`captureBodies`), text only, the first 64 KB.
 */
const network = plugin<NetworkState>('network', INITIAL_NETWORK)

function isDevServer(url: string): boolean {
  const target = new URL(url, location.href)
  return target.origin === location.origin && /^\/(@|__|node_modules\/)/.test(target.pathname)
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const BODY_LIMIT = 64 * 1024
const REDACTED = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie'])

let nextRequest = 1
const requestSpan = () => `req-${Date.now().toString(36)}-${nextRequest++}`

function headerRecord(headers: Iterable<[string, string]>): Record<string, string> {
  const record: Record<string, string> = {}
  for (const [name, value] of headers) {
    record[name.toLowerCase()] = REDACTED.has(name.toLowerCase()) ? '<redacted>' : value
  }
  return record
}

function parseRawHeaders(raw: string): Record<string, string> {
  return headerRecord(
    raw
      .trim()
      .split(/[\r\n]+/)
      .filter(Boolean)
      .map((line) => {
        const at = line.indexOf(':')
        return [line.slice(0, at).trim(), line.slice(at + 1).trim()] as [string, string]
      }),
  )
}

function textual(contentType: string | null | undefined): boolean {
  if (contentType === null || contentType === undefined || contentType === '') {
    return true
  }
  const type = contentType.toLowerCase()
  if (type.startsWith('text/event-stream')) {
    return false
  }
  return type.startsWith('text/') || /json|xml|javascript|x-www-form-urlencoded|graphql/.test(type)
}

function cut(text: string): string {
  return text.length > BODY_LIMIT ? `${text.slice(0, BODY_LIMIT)}… <${Math.round(text.length / 1024)} KB in all>` : text
}

/** A request body as text, or a note of what it was when it is not text. */
function requestBody(body: unknown): string | undefined {
  if (body === undefined || body === null) {
    return undefined
  }
  if (typeof body === 'string') {
    return cut(body)
  }
  const tag = Object.prototype.toString.call(body).slice(8, -1)
  if (tag === 'URLSearchParams') {
    return cut(String(body))
  }
  const size = (body as { size?: number; byteLength?: number }).size ?? (body as { byteLength?: number }).byteLength
  return `<${tag}${size === undefined ? '' : ` ${size} bytes`}>`
}

function shortUrl(url: string): string {
  try {
    const target = new URL(url, location.href)
    return target.origin === location.origin ? target.pathname + target.search : target.href
  } catch {
    return url
  }
}

type Started = { span: string; method: string; url: string; start: number; latency: number }

function logRequest(method: string, url: string, headers: Record<string, string>, body: unknown): Started {
  const state = network.get()
  const started: Started = { span: requestSpan(), method, url, start: performance.now(), latency: state.latency }
  network.log(
    'request',
    `${method} ${shortUrl(url)}`,
    {
      method,
      url,
      headers,
      ...(state.captureBodies ? { body: requestBody(body) } : {}),
      ...(state.latency > 0 ? { latency: state.latency } : {}),
      ...(online(state) ? {} : { offline: true }),
    },
    { level: 'debug', span: started.span, maxString: BODY_LIMIT + 100 },
  )
  return started
}

function logResponse(started: Started, status: number, statusText: string, headers: Record<string, string>, body: string | undefined) {
  const duration = Math.round(performance.now() - started.start)
  const length = headers['content-length']
  network.log(
    'response',
    `${started.method} ${shortUrl(started.url)} → ${status} (${duration} ms)`,
    {
      method: started.method,
      url: started.url,
      status,
      statusText,
      duration,
      headers,
      ...(length === undefined ? {} : { size: Number(length) }),
      ...(body === undefined ? {} : { body }),
      ...(started.latency > 0 ? { latency: started.latency } : {}),
    },
    { level: status >= 400 ? 'warn' : 'info', span: started.span, maxString: BODY_LIMIT + 100 },
  )
}

function logFailure(started: Started, reason: string, offline: boolean) {
  const duration = Math.round(performance.now() - started.start)
  network.log(
    'failed',
    `${started.method} ${shortUrl(started.url)} failed: ${reason}${offline ? ' (offline in the network panel)' : ''} (${duration} ms)`,
    { method: started.method, url: started.url, reason, offline, duration },
    { level: offline ? 'warn' : 'error', span: started.span },
  )
}

const originalFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (isDevServer(url)) {
    return originalFetch(input, init)
  }
  const request = typeof input === 'object' && !(input instanceof URL) ? input : undefined
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
  const headers = headerRecord(new Headers(init?.headers ?? request?.headers))
  const started = logRequest(method, url, headers, init?.body)
  const { latency } = network.get()
  if (latency > 0) {
    await wait(latency)
  }
  if (!online(network.get())) {
    logFailure(started, 'Network request failed', true)
    throw new TypeError('Network request failed')
  }
  let response: Response
  try {
    response = await originalFetch(input, init)
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) {
      logFailure(started, error instanceof Error ? error.message : String(error), false)
    } else {
      logFailure(started, 'aborted', false)
    }
    throw error
  }
  const responseHeaders = headerRecord(response.headers)
  if (network.get().captureBodies && textual(response.headers.get('content-type'))) {
    // Read from a copy, after the app has its response; the event waits for the body.
    response
      .clone()
      .text()
      .then(
        (text) => logResponse(started, response.status, response.statusText, responseHeaders, cut(text)),
        () => logResponse(started, response.status, response.statusText, responseHeaders, undefined),
      )
  } else {
    logResponse(started, response.status, response.statusText, responseHeaders, undefined)
  }
  return response
}

const send = XMLHttpRequest.prototype.send
const open = XMLHttpRequest.prototype.open
const setRequestHeader = XMLHttpRequest.prototype.setRequestHeader
const requests = new WeakMap<XMLHttpRequest, { method: string; url: string; headers: [string, string][] }>()

XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['open']>) {
  requests.set(this, { method: String(args[0]).toUpperCase(), url: String(args[1]), headers: [] })
  return open.apply(this, args)
} as XMLHttpRequest['open']

XMLHttpRequest.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
  requests.get(this)?.headers.push([name, value])
  return setRequestHeader.call(this, name, value)
}

XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
  const request = requests.get(this) ?? { method: 'GET', url: '', headers: [] }
  if (isDevServer(request.url)) {
    return send.call(this, body)
  }
  const started = logRequest(request.method, request.url, headerRecord(request.headers), body)
  let offline = false
  this.addEventListener('loadend', () => {
    if (this.status === 0) {
      logFailure(started, offline ? 'Network request failed' : 'no response', offline)
      return
    }
    const headers = parseRawHeaders(this.getAllResponseHeaders())
    let text: string | undefined
    if (network.get().captureBodies && textual(headers['content-type']) && (this.responseType === '' || this.responseType === 'text')) {
      text = cut(this.responseText)
    }
    logResponse(started, this.status, this.statusText, headers, text)
  })
  const go = () => {
    if (online(network.get())) {
      send.call(this, body)
    } else {
      // What a failed connection looks like to XHR: status 0, then `error`.
      offline = true
      this.dispatchEvent(new ProgressEvent('error'))
      this.dispatchEvent(new ProgressEvent('loadend'))
    }
  }
  const { latency } = network.get()
  if (latency > 0) {
    setTimeout(go, latency)
  } else {
    go()
  }
}
