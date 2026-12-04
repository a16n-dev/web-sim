import { WifiHighIcon } from '@phosphor-icons/react'
import { defineShellPlugin, Field, Segmented, Slider, TextField, Toggle } from 'web-sim/shell'
import { INITIAL_NETWORK, type NetworkState } from './state.ts'

/**
 * The dev server's cookie jar, which the proxy keeps for the app's requests (see `src/node/proxy.ts`). The toolbar's
 * cookie button shows it; these actions are its CLI half, and its clears go through `clearCookies` to be logged.
 */
const COOKIES_PATH = `${import.meta.env.BASE_URL}__web-sim/cookies`

async function cookieJar(method: 'GET' | 'DELETE', domain?: string): Promise<unknown> {
  const query = domain === undefined ? '' : `?domain=${encodeURIComponent(domain)}`
  const response = await fetch(`${COOKIES_PATH}${query}`, { method })
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
    throw new Error('No cookie jar: the network proxy is off (proxy: false in the config)')
  }
  return response.json()
}

const plural = (n: number) => `${n} cookie${n === 1 ? '' : 's'}`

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
  Panel: ({ state, set }) => (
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
    </>
  ),
})
