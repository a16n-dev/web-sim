import './shell.css'
import { createRoot } from 'react-dom/client'
import { appInfo, defaultDevice, devices } from 'virtual:web-sim/sim-config'
import { HostStore } from './host.ts'
import { Shell } from './Shell.tsx'

const host = new HostStore(devices, defaultDevice, appInfo)
window.__webSimHost = host

createRoot(document.getElementById('root')!).render(<Shell host={host} />)
