import type { IncomingMessage, ServerResponse } from 'node:http'
import { Readable } from 'node:stream'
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
 * host and path, until they expire. Kept for the dev server's life.
 */
class CookieJar {
  private readonly hosts = new Map<string, Map<string, Cookie>>()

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

export function appProxy(): Plugin {
  const jar = new CookieJar()
  return {
    name: 'web-sim:proxy',
    configureServer(server) {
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
