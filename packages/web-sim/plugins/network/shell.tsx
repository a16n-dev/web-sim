import { TrashIcon, WifiHighIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Button, defineShellPlugin, Field, IconButton, List, ListItem, Section, Segmented, Slider, TextField, Toggle } from 'web-sim/shell'
import { INITIAL_NETWORK, type NetworkState } from './state.ts'

/** The dev server's cookie jar, which the proxy keeps for the app's requests (see `src/node/proxy.ts`). */
const COOKIES_PATH = '/__web-sim/cookies'

type Cookies = Record<string, { name: string; path: string; expires: number | null }[]>

async function cookieJar(method: 'GET' | 'DELETE', domain?: string): Promise<unknown> {
  const query = domain === undefined ? '' : `?domain=${encodeURIComponent(domain)}`
  const response = await fetch(`${COOKIES_PATH}${query}`, { method })
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
    throw new Error('No cookie jar: the network proxy is off (proxy: false in the config)')
  }
  return response.json()
}

function count(cookies: Cookies): number {
  return Object.values(cookies).reduce((total, list) => total + list.length, 0)
}

const plural = (n: number) => `${n} cookie${n === 1 ? '' : 's'}`

/** The jar's cookies, kept current from the dev server's `web-sim:cookies` messages. Null while loading or with no jar. */
function useCookies(): Cookies | null {
  const [cookies, setCookies] = useState<Cookies | null>(null)
  useEffect(() => {
    let live = true
    cookieJar('GET').then(
      (list) => live && setCookies(list as Cookies),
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

function CookiesSection({ run }: { run: (action: string, args?: unknown) => unknown }) {
  const cookies = useCookies()
  if (cookies === null) {
    return null
  }
  const domains = Object.entries(cookies)
  return (
    <Section
      title={`Cookies · ${count(cookies)}`}
      actions={
        <Button disabled={domains.length === 0} onClick={() => void run('clearCookies')}>
          Clear
        </Button>
      }
    >
      <List empty="No cookies">
        {domains.map(([domain, list]) => (
          <ListItem
            key={domain}
            mono
            title={domain}
            badge={String(list.length)}
            detail={list.map((cookie) => (cookie.path === '/' ? cookie.name : `${cookie.name} (${cookie.path})`)).join(', ')}
            actions={<IconButton icon={TrashIcon} title={`Clear ${domain}`} onClick={() => void run('clearCookies', { domain })} />}
          />
        ))}
      </List>
    </Section>
  )
}

export default defineShellPlugin<NetworkState>({
  id: 'network',
  title: 'Network',
  icon: WifiHighIcon,
  initialState: INITIAL_NETWORK,
  statusBar: (state) => ({
    connection: state.airplaneMode && state.connection === 'cellular' ? 'none' : state.connection,
    airplaneMode: state.airplaneMode,
  }),
  actions: {
    offline: (context) => context.set({ connection: 'none' }),
    online: (context) => context.set({ connection: 'wifi', airplaneMode: false, internetReachable: true }),
    /** The phone's cookies, by domain: names, paths and expiry, not values. */
    cookies: () => cookieJar('GET'),
    /** Empties the phone's cookie jar, or one domain's cookies with `{"domain": "api.example.com"}`. */
    clearCookies: async (context, args) => {
      const domain = (args as { domain?: string } | undefined)?.domain
      const { cleared } = (await cookieJar('DELETE', domain)) as { cleared: number }
      context.log('cookies.cleared', `Cleared ${plural(cleared)}${domain === undefined ? '' : ` for ${domain}`}`, { domain: domain ?? null, cleared })
      return { cleared }
    },
  },
  Panel: ({ state, set, run }) => (
    <>
      <Segmented
        label="Connection"
        value={state.connection}
        options={[
          { value: 'wifi', label: 'Wi-Fi' },
          { value: 'cellular', label: 'Cellular' },
          { value: 'none', label: 'None' },
        ]}
        onChange={(connection) => set({ connection })}
      />
      <Toggle label="Internet reachable" checked={state.internetReachable} onChange={(internetReachable) => set({ internetReachable })} />
      <Toggle label="Airplane mode" checked={state.airplaneMode} onChange={(airplaneMode) => set({ airplaneMode })} />
      <Field label="Latency" value={state.latency === 0 ? 'None' : `${state.latency} ms`}>
        <Slider label="Latency" value={state.latency} min={0} max={3000} step={50} onChange={(latency) => set({ latency })} />
      </Field>
      <Field label="IP address">
        <TextField label="IP address" value={state.ipAddress} onChange={(ipAddress) => set({ ipAddress })} />
      </Field>
      <Toggle label="Log bodies" checked={state.captureBodies} onChange={(captureBodies) => set({ captureBodies })} />
      <CookiesSection run={run} />
    </>
  ),
})
