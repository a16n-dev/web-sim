import './shell.css'
import { IconContext } from '@phosphor-icons/react'
import { createRoot } from 'react-dom/client'
import { appInfo, defaultDevice, devices, plugins } from 'virtual:web-sim/sim-config'
import { listenForControl } from './control.ts'
import { installTooltips } from './tooltips.ts'
import { HostStore } from './host.ts'
import { Shell } from './Shell.tsx'

const host = new HostStore(devices, defaultDevice, appInfo, plugins)
window.__webSimHost = host
host.plugins.start()
listenForControl(host)
installTooltips(document)

// One icon set and weight for the whole shell (toolbar, panels, system UI drawn in the phone). Plugin panels that
// use Phosphor icons pick up the same weight.
createRoot(document.getElementById('root')!).render(
  <IconContext.Provider value={{ weight: 'bold' }}>
    <Shell host={host} />
  </IconContext.Provider>,
)
