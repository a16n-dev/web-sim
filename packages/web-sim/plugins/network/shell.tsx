import { WifiHighIcon } from '@phosphor-icons/react'
import { defineShellPlugin, Field, Segmented, Slider, TextField, Toggle } from 'web-sim/shell'
import { INITIAL_NETWORK, type NetworkState } from './state.ts'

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
