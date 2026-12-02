import { CookieIcon, TrashIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { HostStore } from './host.ts'

/** The dev server's cookie jar, which its proxy keeps for the app's requests (`src/node/proxy.ts`). */
const COOKIES_PATH = '/__web-sim/cookies'

type Cookies = Record<string, { name: string; path: string; expires: number | null }[]>

/**
 * The jar's cookies, kept current from the dev server's `web-sim:cookies` messages. Null while loading, or when there
 * is no jar (the proxy is off).
 */
function useCookies(): Cookies | null {
  const [cookies, setCookies] = useState<Cookies | null>(null)
  useEffect(() => {
    let live = true
    fetch(COOKIES_PATH)
      .then((response) => (response.ok && (response.headers.get('content-type') ?? '').includes('json') ? response.json() : null))
      .then(
        (list: Cookies | null) => live && setCookies(list),
        () => live && setCookies(null),
      )
    const hot = import.meta.hot
    const onChange = (list: Cookies) => live && setCookies(list)
    hot?.on('web-sim:cookies', onChange)
    return () => {
      live = false
      hot?.off('web-sim:cookies', onChange)
    }
  }, [])
  return cookies
}

/**
 * The toolbar's cookie button and its popover: the phone's cookies by domain, cleared in full or one domain at a
 * time. A clear goes through the network plugin's `clearCookies` action, as `web-sim run network clearCookies` does,
 * so it is logged the same way.
 */
export function CookiesButton({ host }: { host: HostStore }) {
  const cookies = useCookies()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) {
      return
    }
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onPointer, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onPointer, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])
  if (cookies === null) {
    return null
  }
  const clear = (domain?: string) => {
    if (host.plugins.plugins.some((plugin) => plugin.id === 'network')) {
      void host.plugins.run('network', 'clearCookies', domain === undefined ? undefined : { domain })
    } else {
      void fetch(`${COOKIES_PATH}${domain === undefined ? '' : `?domain=${encodeURIComponent(domain)}`}`, { method: 'DELETE' })
    }
  }
  const domains = Object.entries(cookies)
  const total = domains.reduce((sum, [, list]) => sum + list.length, 0)
  const label = open ? 'Hide cookies' : `Cookies (${total})`
  return (
    <div className="ws-popover-anchor" ref={root}>
      <button type="button" className="ws-icon-button" onClick={() => setOpen(!open)} data-tooltip={label} aria-label={label} aria-pressed={open} aria-expanded={open}>
        <CookieIcon size={16} />
      </button>
      {open && (
        <div className="ws-popover ws-cookies" role="dialog" aria-label="Cookies">
          <div className="ws-popover-head">
            <span className="ws-popover-title">Cookies · {total}</span>
            <button type="button" className="ws-text-button" disabled={total === 0} onClick={() => clear()}>
              Clear all
            </button>
          </div>
          {domains.length === 0 ? (
            <div className="ws-popover-empty">No cookies</div>
          ) : (
            <ul className="ws-cookie-list">
              {domains.map(([domain, list]) => (
                <li key={domain}>
                  <div className="ws-cookie-text">
                    <span className="ws-cookie-domain">
                      {domain} <span className="ws-cookie-count">{list.length}</span>
                    </span>
                    <span className="ws-cookie-names">
                      {list.map((cookie) => (cookie.path === '/' ? cookie.name : `${cookie.name} (${cookie.path})`)).join(', ')}
                    </span>
                  </div>
                  <button type="button" className="ws-icon-button ws-cookie-clear" onClick={() => clear(domain)} data-tooltip={`Clear ${domain}`} aria-label={`Clear ${domain}`}>
                    <TrashIcon size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
