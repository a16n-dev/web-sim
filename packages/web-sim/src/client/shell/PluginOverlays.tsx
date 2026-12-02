import { useSyncExternalStore } from 'react'
import type { ShellPlugin } from '../../plugin/types.ts'
import type { SimState } from '../../runtime/index.ts'
import { screenSize } from './geometry.ts'
import { USER } from './events.ts'
import type { PluginStore } from './plugins.ts'

/**
 * Plugins' `Overlay`s, drawn on the screen over the app and under the system bars.
 */
export function PluginOverlays({ store, sim }: { store: PluginStore; sim: SimState }) {
  const drawn = store.plugins.filter((plugin) => plugin.Overlay !== undefined)
  if (drawn.length === 0) {
    return null
  }
  return (
    <div className="ws-plugin-overlays">
      {drawn.map((plugin) => (
        <PluginOverlay key={plugin.id} plugin={plugin} store={store} sim={sim} />
      ))}
    </div>
  )
}

function PluginOverlay({ plugin, store, sim }: { plugin: ShellPlugin; store: PluginStore; sim: SimState }) {
  const subscribe = (listener: () => void) => store.subscribe(plugin.id, listener)
  const state = useSyncExternalStore(subscribe, () => store.get(plugin.id)!)
  const Overlay = plugin.Overlay!
  const { device, orientation } = sim
  return (
    <Overlay
      state={state}
      context={store.context(plugin, USER)}
      run={(action, args) => store.run(plugin.id, action, args)}
      sim={sim}
      device={device}
      orientation={orientation}
      screen={screenSize(device, orientation)}
      insets={device.insets[orientation]}
    />
  )
}
