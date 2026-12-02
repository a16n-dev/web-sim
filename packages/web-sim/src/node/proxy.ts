import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import net, { type Socket } from 'node:net'
import { Readable, type Duplex } from 'node:stream'
import tls from 'node:tls'
import type { Plugin } from 'vite'

/**
 * A phone's requests go straight to the server; a browser's cross-origin requests need the server to allow the page's
 * origin (CORS), which an API built for an app never does. So the app's cross-origin requests come here, and the dev
 * server makes them as the phone would: with no `Origin`, with the headers the app set (`Cookie` and `User-Agent`
 * too, which a browser won't let a page set), and with the phone's cookie jar.
 *
 * The browser half is the network plugin's `app.ts`. It sends the target as `?url=`, and the app's headers as JSON in
 * `x-web-sim-headers`. The response comes back as the server sent it, except `Set-Cookie`, which a browser hides from
 * pages; it comes as JSON in `x-web-sim-set-cookie`, for the browser half to give back to the app as React Native's
 * fetch does.
 */
export const PROXY_PATH = '/__web-sim/proxy'
/**
 * WebSockets to other servers come here: a browser's carry the page's `Origin` and none of the phone's cookies, so a
 * server that checks either turns them away. `?url=` is the target, `&headers=` the app's headers as JSON (React
 * Native's third constructor argument), `&offline=1` a socket the network panel has cut off.
 */
export const WEBSOCKET_PATH = '/__web-sim/websocket'
/**
 * The cookie jar, for the network panel: GET lists it by domain (names, paths, expiry; no values, which the event log
 * keeps out too), DELETE clears it, or one domain's with `?domain=`. Each change is also sent to the shell as the
 * `web-sim:cookies` message, with the same list.
 */
export const COOKIES_PATH = '/__web-sim/cookies'

/** A cookie as the panel and the CLI see it. */
export type CookieSummary = { name: string; path: string; expires: number | null }

/** Headers that belong to one hop, which a proxy doesn't pass on. */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'host',
  'content-length',
])

/** What React Native's networking sends as its user agent when the app sets none. */
const USER_AGENTS: Record<string, string> = {
  ios: 'CFNetwork/3826.400.120 Darwin/25.0.0',
  android: 'okhttp/4.12.0',
}

type Cookie = { name: string; value: string; path: string; expires: number | null }

/**
 * The phone's cookie jar (NSHTTPCookieStorage, OkHttp's CookieJar): cookies a server sets are sent back to it, by
 * host and path, until they expire. Kept in a file, so like the phone's it outlives the app and the dev server.
 */
class CookieJar {
  private readonly hosts = new Map<string, Map<string, Cookie>>()
  private saving: ReturnType<typeof setTimeout> | null = null
  private readonly file: string | null
  /** Called after each change to what the jar holds. */
  onChange: (() => void) | null = null

  constructor(file: string | null) {
    this.file = file
    if (file === null) {
      return
    }
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Cookie[]>
      for (const [domain, cookies] of Object.entries(saved)) {
        this.hosts.set(domain, new Map(cookies.map((cookie) => [`${cookie.name};${cookie.path}`, cookie])))
      }
    } catch {
      // No jar yet.
    }
  }

  private save() {
    const file = this.file
    if (file === null || this.saving !== null) {
      return
    }
    this.saving = setTimeout(() => {
      this.saving = null
      const json = Object.fromEntries([...this.hosts].map(([domain, jar]) => [domain, [...jar.values()]]))
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify(json, null, 2))
    }, 200)
  }

  store(url: URL, setCookies: string[]) {
    for (const header of setCookies) {
      const [pair = '', ...attributes] = header.split(';')
      const at = pair.indexOf('=')
      if (at < 1) {
        continue
      }
      const cookie: Cookie = { name: pair.slice(0, at).trim(), value: pair.slice(at + 1).trim(), path: '/', expires: null }
      let domain = url.hostname
      for (const attribute of attributes) {
        const [key = '', ...rest] = attribute.split('=')
        const value = rest.join('=').trim()
        switch (key.trim().toLowerCase()) {
          case 'path':
            cookie.path = value || '/'
            break
          case 'domain':
            domain = value.replace(/^\./, '').toLowerCase() || domain
            break
          case 'max-age':
            cookie.expires = Date.now() + Number(value) * 1000
            break
          case 'expires':
            cookie.expires ??= Date.parse(value)
            break
        }
      }
      const jar = this.hosts.get(domain) ?? new Map<string, Cookie>()
      this.hosts.set(domain, jar)
      const key = `${cookie.name};${cookie.path}`
      if (cookie.expires !== null && cookie.expires <= Date.now()) {
        jar.delete(key)
      } else {
        jar.set(key, cookie)
      }
    }
    if (setCookies.length > 0) {
      this.save()
      this.onChange?.()
    }
  }

  /** The cookies held now, by domain, expired ones left out. */
  list(): Record<string, CookieSummary[]> {
    const now = Date.now()
    const domains: Record<string, CookieSummary[]> = {}
    for (const [domain, jar] of [...this.hosts].sort(([a], [b]) => a.localeCompare(b))) {
      const cookies = [...jar.values()]
        .filter((cookie) => cookie.expires === null || cookie.expires > now)
        .map(({ name, path, expires }) => ({ name, path, expires }))
      if (cookies.length > 0) {
        domains[domain] = cookies
      }
    }
    return domains
  }

  /** Empties the jar, or one domain's cookies. Returns how many cookies it held. */
  clear(domain?: string): number {
    const domains = domain === undefined ? [...this.hosts.keys()] : [domain.replace(/^\./, '').toLowerCase()]
    let count = 0
    for (const name of domains) {
      count += this.hosts.get(name)?.size ?? 0
      this.hosts.delete(name)
    }
    this.save()
    this.onChange?.()
    return count
  }

  header(url: URL): string | null {
    const now = Date.now()
    const cookies: string[] = []
    for (const [domain, jar] of this.hosts) {
      if (url.hostname !== domain && !url.hostname.endsWith(`.${domain}`)) {
        continue
      }
      for (const [key, cookie] of jar) {
        if (cookie.expires !== null && cookie.expires <= now) {
          jar.delete(key)
        } else if (url.pathname.startsWith(cookie.path)) {
          cookies.push(`${cookie.name}=${cookie.value}`)
        }
      }
    }
    return cookies.length > 0 ? cookies.join('; ') : null
  }
}

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function fail(res: ServerResponse, status: number, message: string) {
  res.statusCode = status
  res.setHeader('Content-Type', 'text/plain')
  res.setHeader('x-web-sim-proxy-error', '1')
  res.end(message)
}

/** `jarFile` keeps the phone's cookies between runs; null keeps them in memory. */
export function appProxy(jarFile: string | null = null): Plugin {
  const jar = new CookieJar(jarFile)
  return {
    name: 'web-sim:proxy',
    configureServer(server) {
      jar.onChange = () => server.ws.send('web-sim:cookies', jar.list())
      server.middlewares.use(COOKIES_PATH, (req: IncomingMessage, res: ServerResponse) => {
        res.setHeader('Content-Type', 'application/json')
        if (req.method === 'DELETE') {
          const domain = new URL(req.url ?? '', 'http://localhost').searchParams.get('domain') ?? undefined
          const cleared = jar.clear(domain)
          res.end(JSON.stringify({ cleared, domains: jar.list() }))
        } else {
          res.end(JSON.stringify(jar.list()))
        }
      })
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        if (req.url?.startsWith(WEBSOCKET_PATH)) {
          tunnelWebSocket(req, socket as Socket, head, jar)
        }
      })
      server.middlewares.use(PROXY_PATH, async (req: IncomingMessage, res: ServerResponse) => {
        const query = new URL(req.url ?? '', 'http://localhost').searchParams
        let target: URL
        try {
          target = new URL(query.get('url') ?? '')
        } catch {
          fail(res, 400, 'web-sim proxy: ?url= must be an absolute URL')
          return
        }
        if (target.protocol !== 'http:' && target.protocol !== 'https:') {
          fail(res, 400, `web-sim proxy: only http and https URLs, not ${target.protocol}`)
          return
        }
        let appHeaders: [string, string][] = []
        try {
          appHeaders = JSON.parse(String(req.headers['x-web-sim-headers'] ?? '[]')) as [string, string][]
        } catch {
          fail(res, 400, 'web-sim proxy: x-web-sim-headers must be JSON')
          return
        }
        const headers = new Headers()
        for (const [name, value] of appHeaders) {
          if (!HOP_BY_HOP.has(name.toLowerCase())) {
            headers.append(name, value)
          }
        }
        // A FormData body's type, with its boundary, is set by the browser on the request it sends here.
        const bodyType = req.headers['content-type']
        if (!headers.has('content-type') && typeof bodyType === 'string') {
          headers.set('content-type', bodyType)
        }
        if (!headers.has('user-agent')) {
          headers.set('user-agent', USER_AGENTS[String(req.headers['x-web-sim-platform'])] ?? USER_AGENTS.ios)
        }
        const appCookie = headers.get('cookie')
        let method = (req.method ?? 'GET').toUpperCase()
        let body: Buffer | undefined = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req)
        const abort = new AbortController()
        res.on('close', () => abort.abort())
        let url = target
        let response: Response
        let setCookies: string[]
        // Redirects are followed here, not by fetch, so the cookies each hop sets reach the jar and the next hop, as a
        // phone's networking does.
        for (let hop = 0; ; hop++) {
          const cookies = appCookie ?? jar.header(url)
          if (cookies === null) {
            headers.delete('cookie')
          } else {
            headers.set('cookie', cookies)
          }
          try {
            response = await fetch(url, { method, headers, body: body as BodyInit | undefined, redirect: 'manual', signal: abort.signal })
          } catch (error) {
            const cause = (error as { cause?: { code?: string; message?: string } }).cause
            fail(res, 502, `web-sim proxy: ${cause?.code ?? cause?.message ?? (error as Error).message}`)
            return
          }
          setCookies = response.headers.getSetCookie()
          jar.store(url, setCookies)
          const location = response.headers.get('location')
          if (response.status < 300 || response.status > 308 || response.status === 304 || location === null || hop === 20) {
            break
          }
          url = new URL(location, url)
          // 303, and 301/302 after a POST, continue as a GET without the body, as browsers and phones do.
          if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === 'POST')) {
            method = 'GET'
            body = undefined
            headers.delete('content-type')
          }
          await response.body?.cancel()
        }
        res.statusCode = response.status
        res.statusMessage = response.statusText
        response.headers.forEach((value, name) => {
          // fetch has already undone the content encoding.
          if (!HOP_BY_HOP.has(name) && name !== 'set-cookie' && name !== 'content-encoding') {
            res.setHeader(name, value)
          }
        })
        if (setCookies.length > 0) {
          res.setHeader('x-web-sim-set-cookie', JSON.stringify(setCookies))
        }
        res.setHeader('x-web-sim-url', url.href)
        if (response.body === null) {
          res.end()
          return
        }
        Readable.fromWeb(response.body as never)
          .on('error', () => res.destroy())
          .pipe(res)
      })
    },
  }
}

/**
 * Opens the app's WebSocket to its server as the phone would, then joins the two connections byte for byte. The
 * browser's handshake key goes upstream unchanged, so the server's answer is valid for the browser, and frames pass
 * through untouched (the browser masks them, as a client must).
 */
function tunnelWebSocket(req: IncomingMessage, client: Socket, head: Buffer, jar: CookieJar) {
  const query = new URL(req.url ?? '', 'http://localhost').searchParams
  const reject = (status: string) => {
    client.end(`HTTP/1.1 ${status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`)
  }
  let target: URL
  try {
    target = new URL(query.get('url') ?? '')
  } catch {
    reject('400 Bad Request')
    return
  }
  if ((target.protocol !== 'ws:' && target.protocol !== 'wss:') || query.get('offline') === '1') {
    reject('400 Bad Request')
    return
  }
  let appHeaders: Record<string, string> = {}
  try {
    appHeaders = JSON.parse(query.get('headers') ?? '{}') as Record<string, string>
  } catch {
    // An unreadable header list is sent as none.
  }
  const secure = target.protocol === 'wss:'
  const port = Number(target.port || (secure ? 443 : 80))
  const lines = [
    `GET ${target.pathname}${target.search} HTTP/1.1`,
    `Host: ${target.host}`,
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Key: ${req.headers['sec-websocket-key'] ?? ''}`,
    'Sec-WebSocket-Version: 13',
  ]
  for (const name of ['sec-websocket-protocol', 'sec-websocket-extensions']) {
    const value = req.headers[name]
    if (typeof value === 'string') {
      lines.push(`${name}: ${value}`)
    }
  }
  const names = new Set(Object.keys(appHeaders).map((name) => name.toLowerCase()))
  for (const [name, value] of Object.entries(appHeaders)) {
    if (!HOP_BY_HOP.has(name.toLowerCase()) && !/^(upgrade|sec-websocket-)/i.test(name)) {
      lines.push(`${name}: ${String(value).replace(/[\r\n]/g, ' ')}`)
    }
  }
  if (!names.has('user-agent')) {
    lines.push(`User-Agent: ${USER_AGENTS[query.get('platform') ?? ''] ?? USER_AGENTS.ios}`)
  }
  const cookies = jar.header(new URL(`${secure ? 'https' : 'http'}://${target.host}${target.pathname}`))
  if (cookies !== null && !names.has('cookie')) {
    lines.push(`Cookie: ${cookies}`)
  }
  const upstream: Socket = secure ? tls.connect({ host: target.hostname, port, servername: target.hostname }) : net.connect({ host: target.hostname, port })
  upstream.on('error', () => {
    if (!client.destroyed) {
      reject('502 Bad Gateway')
    }
  })
  client.on('error', () => upstream.destroy())
  upstream.once(secure ? 'secureConnect' : 'connect', () => {
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`)
    if (head.length > 0) {
      upstream.write(head)
    }
  })
  // The server's answer is read up to the end of its headers, to keep the cookies it sets and drop them from what
  // the browser gets (they belong to the server's domain, not the dev server's).
  let buffered = Buffer.alloc(0)
  const onData = (chunk: Buffer) => {
    buffered = Buffer.concat([buffered, chunk])
    const end = buffered.indexOf('\r\n\r\n')
    if (end === -1) {
      return
    }
    upstream.off('data', onData)
    const headLines = buffered.subarray(0, end).toString('latin1').split('\r\n')
    const rest = buffered.subarray(end + 4)
    const setCookies = headLines.filter((line) => /^set-cookie:/i.test(line)).map((line) => line.slice(line.indexOf(':') + 1).trim())
    jar.store(new URL(`${secure ? 'https' : 'http'}://${target.host}${target.pathname}`), setCookies)
    const forwarded = headLines.filter((line) => !/^set-cookie:/i.test(line))
    client.write(`${forwarded.join('\r\n')}\r\n\r\n`)
    if (!/^HTTP\/1\.1 101/.test(headLines[0] ?? '')) {
      client.end(rest)
      upstream.destroy()
      return
    }
    if (rest.length > 0) {
      client.write(rest)
    }
    upstream.pipe(client)
    client.pipe(upstream)
  }
  upstream.on('data', onData)
  upstream.on('close', () => client.destroy())
  client.on('close', () => upstream.destroy())
}
