import { getState, plugin } from 'web-sim/runtime'
import { INITIAL_NETWORK, type NetworkState, online } from './state.ts'

/**
 * The app's requests obey the network panel: offline, they fail as React Native's do (`TypeError: Network request
 * failed`); with latency, they wait first. The dev server's own requests are left alone.
 *
 * Each request is logged: `network.request` (debug), then `network.response` (a warning from 400 up) or
 * `network.failed`, all with the request's span. Credentials in headers are always redacted; bodies are kept only
 * with the panel's "Log bodies" (`captureBodies`), text only, the first 64 KB.
 *
 * Cross-origin requests go through the dev server's proxy (`src/node/proxy.ts`), as a phone makes them: no CORS, the
 * headers the app sets, a cookie jar, and `Set-Cookie` readable on the response. The app sees the URL it asked for.
 */
declare const __WEB_SIM_PROXY__: boolean
const network = plugin<NetworkState>('network', INITIAL_NETWORK)

function isDevServer(url: string): boolean {
  const target = new URL(url, location.href)
  const base = import.meta.env.BASE_URL
  return target.origin === location.origin && target.pathname.startsWith(base) && /^(@|__|node_modules\/)/.test(target.pathname.slice(base.length))
}

const PROXY_PATH = `${import.meta.env.BASE_URL}__web-sim/proxy`

/** The proxy's URL for a request, or null for one the browser can make itself (same origin, data:, blob:). */
function proxyUrl(url: string): string | null {
  if (!__WEB_SIM_PROXY__) {
    return null
  }
  let target: URL
  try {
    target = new URL(url, location.href)
  } catch {
    return null
  }
  if ((target.protocol !== 'http:' && target.protocol !== 'https:') || target.origin === location.origin) {
    return null
  }
  return `${location.origin}${PROXY_PATH}?url=${encodeURIComponent(target.href)}`
}

function proxyHeaders(headers: [string, string][]): Record<string, string> {
  return { 'x-web-sim-headers': JSON.stringify(headers), 'x-web-sim-platform': getState().device.platform }
}

/** The response headers the app sees: the proxy's own taken out, and `Set-Cookie` back in, as React Native gives it. */
function appHeaders(proxied: Headers): Headers {
  const headers = new Headers(proxied)
  const setCookies = headers.get('x-web-sim-set-cookie')
  headers.delete('x-web-sim-set-cookie')
  headers.delete('x-web-sim-url')
  if (setCookies !== null) {
    for (const cookie of JSON.parse(setCookies) as string[]) {
      // A Headers made in JS can hold Set-Cookie; only a network response's can't.
      headers.append('set-cookie', cookie)
    }
  }
  return headers
}

/** Gives a proxied response the headers and URL of the request the app made. */
function dress(response: Response, headers: Headers, url: string): Response {
  const clone = response.clone.bind(response)
  Object.defineProperties(response, {
    headers: { value: headers },
    url: { value: url },
    clone: { value: () => dress(clone(), new Headers(headers), url) },
  })
  return response
}

async function proxiedFetch(target: string, input: RequestInfo | URL, init: RequestInit | undefined): Promise<Response> {
  const request = typeof input === 'object' && !(input instanceof URL) ? input : undefined
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase()
  const headers = [...new Headers(init?.headers ?? request?.headers).entries()]
  let body = init?.body
  if (body === undefined && request !== undefined && method !== 'GET' && method !== 'HEAD') {
    body = await request.arrayBuffer()
  }
  const response = await originalFetch(target, {
    method,
    headers: proxyHeaders(headers),
    body,
    signal: init?.signal ?? request?.signal,
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  } as RequestInit)
  if (response.headers.has('x-web-sim-proxy-error')) {
    // What React Native's fetch throws when it can't reach the server; the log has the reason.
    throw Object.assign(new TypeError('Network request failed'), { proxyReason: await response.text() })
  }
  return dress(response, appHeaders(response.headers), response.headers.get('x-web-sim-url') ?? new URL(target).searchParams.get('url') ?? '')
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
  return headerRecord(parseHeaderLines(raw))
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
    const target = proxyUrl(url)
    response = await (target === null ? originalFetch(input, init) : proxiedFetch(target, input, init))
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) {
      const reason = (error as { proxyReason?: string }).proxyReason ?? (error instanceof Error ? error.message : String(error))
      logFailure(started, reason, false)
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
const getResponseHeader = XMLHttpRequest.prototype.getResponseHeader
const getAllResponseHeaders = XMLHttpRequest.prototype.getAllResponseHeaders
const requests = new WeakMap<XMLHttpRequest, { method: string; url: string; headers: [string, string][]; proxied: boolean }>()

XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest['open']>) {
  const url = new URL(String(args[1]), location.href).href
  const target = proxyUrl(url)
  requests.set(this, { method: String(args[0]).toUpperCase(), url: String(args[1]), headers: [], proxied: target !== null })
  if (target === null) {
    return open.apply(this, args)
  }
  const xhr = this
  // The app reads the response as the server sent it, with Set-Cookie, from the URL it asked for.
  Object.defineProperties(xhr, {
    responseURL: { configurable: true, get: () => getResponseHeader.call(xhr, 'x-web-sim-url') ?? url },
    getAllResponseHeaders: {
      configurable: true,
      value: () => {
        const raw = getAllResponseHeaders.call(xhr)
        if (raw === '') {
          return raw
        }
        const lines: string[] = []
        appHeaders(new Headers(parseHeaderLines(raw))).forEach((value, name) => lines.push(`${name}: ${value}`))
        return `${lines.join('\r\n')}\r\n`
      },
    },
    getResponseHeader: {
      configurable: true,
      value: (name: string) => (getAllResponseHeaders.call(xhr) === '' ? null : appHeaders(new Headers(parseHeaderLines(getAllResponseHeaders.call(xhr)))).get(name)),
    },
  })
  return open.call(this, args[0], target, args[2] ?? true, args[3], args[4])
} as XMLHttpRequest['open']

XMLHttpRequest.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
  const request = requests.get(this)
  request?.headers.push([name, value])
  // A proxied request's headers go to the proxy as one, so the ones a browser forbids (Cookie, User-Agent) get there.
  return request?.proxied ? undefined : setRequestHeader.call(this, name, value)
}

function parseHeaderLines(raw: string): [string, string][] {
  return raw
    .trim()
    .split(/[\r\n]+/)
    .filter(Boolean)
    .map((line) => {
      const at = line.indexOf(':')
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()]
    })
}

XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
  const request = requests.get(this) ?? { method: 'GET', url: '', headers: [] as [string, string][], proxied: false }
  if (isDevServer(request.url)) {
    return send.call(this, body)
  }
  const started = logRequest(request.method, request.url, headerRecord(request.headers), body)
  if (request.proxied) {
    for (const [name, value] of Object.entries(proxyHeaders(request.headers))) {
      setRequestHeader.call(this, name, value)
    }
  }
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

const BrowserWebSocket = window.WebSocket
const WEBSOCKET_PATH = `${import.meta.env.BASE_URL}__web-sim/websocket`

/**
 * React Native's WebSocket: one to another server goes through the dev server (`src/node/proxy.ts`), which opens it
 * as the phone would, without the page's `Origin`, with the phone's cookies and the headers given as the third
 * argument (`{ headers }`, which React Native accepts and browsers don't). Offline in the network panel, it fails as
 * a phone's does: `error`, then `close`. Each socket is logged as `network.websocket` and `network.websocket-closed`.
 */
class SimWebSocket extends BrowserWebSocket {
  private readonly appUrl: string

  constructor(url: string | URL, protocols?: string | string[], options?: { headers?: Record<string, string> }) {
    const target = new URL(String(url), location.href)
    const proxied = __WEB_SIM_PROXY__ && target.host !== location.host && (target.protocol === 'ws:' || target.protocol === 'wss:')
    const isOnline = online(network.get())
    let socketUrl = target.href
    if (proxied || !isOnline) {
      const query = new URLSearchParams({ url: target.href, platform: getState().device.platform })
      if (options?.headers !== undefined) {
        query.set('headers', JSON.stringify(options.headers))
      }
      if (!isOnline) {
        query.set('offline', '1')
      }
      socketUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${WEBSOCKET_PATH}?${query}`
    }
    super(socketUrl, protocols)
    this.appUrl = target.href
    const span = requestSpan()
    const start = performance.now()
    network.log('websocket', `WebSocket ${shortUrl(target.href)}`, { url: target.href, ...(isOnline ? {} : { offline: true }) }, { level: 'debug', span })
    this.addEventListener('open', () => network.log('websocket-open', `WebSocket ${shortUrl(target.href)} open`, { url: target.href }, { span }))
    this.addEventListener('close', (event) => {
      const duration = Math.round(performance.now() - start)
      network.log(
        'websocket-closed',
        `WebSocket ${shortUrl(target.href)} closed: ${event.code}${event.reason ? ` ${event.reason}` : ''}${isOnline ? '' : ' (offline in the network panel)'} (${duration} ms)`,
        { url: target.href, code: event.code, reason: event.reason, clean: event.wasClean, duration },
        { level: event.code === 1000 || event.code === 1001 ? 'info' : 'warn', span },
      )
    })
  }

  get url(): string {
    return this.appUrl
  }
}

window.WebSocket = SimWebSocket as unknown as typeof WebSocket
