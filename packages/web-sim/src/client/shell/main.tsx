import './shell.css'
import { createRoot } from 'react-dom/client'
import { appInfo, defaultDevice, devices, plugins } from 'virtual:web-sim/sim-config'
import { listenForControl } from './control.ts'
import { HostStore } from './host.ts'
import { Shell } from './Shell.tsx'

const host = new HostStore(devices, defaultDevice, appInfo, plugins)
window.__webSimHost = host
host.plugins.start()
listenForControl(host)

createRoot(document.getElementById('root')!).render(<Shell host={host} />)
