#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { DEVICES } from '../src/devices/catalog.ts'
import { diagnose, printDiagnosis } from '../src/node/doctor.ts'
import { loadContext, runDevServer } from '../src/node/server.ts'

const HELP = `web-sim — a React Native device simulator in a Chrome tab

Usage: web-sim <command> [options]

Commands:
  dev              Start the simulator for the app in the current directory
    --port <n>       Port (default 5310, or 'port' in web-sim.config.ts)
    --open           Open it in the browser
  doctor           How each dependency runs in the simulator
    --all            Include plain JS packages
  devices          List the built-in devices

Options:
  --root <dir>     The app's directory (default: the current directory)
  -h, --help       Show this help
`

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string' },
    open: { type: 'boolean' },
    all: { type: 'boolean' },
    root: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})

const root = values.root ?? process.cwd()
const [command] = positionals

switch (command) {
  case 'dev': {
    const port = values.port === undefined ? undefined : Number(values.port)
    await runDevServer(root, { port })
    if (values.open) {
      const { exec } = await import('node:child_process')
      exec(`open http://localhost:${port ?? 5310}/`)
    }
    break
  }
  case 'doctor': {
    const context = await loadContext(root)
    process.exitCode = printDiagnosis(diagnose(context), values.all ?? false)
    break
  }
  case 'devices': {
    for (const device of DEVICES) {
      console.log(
        `${device.id.padEnd(20)} ${device.label.padEnd(22)} ${device.platform.padEnd(8)} ${device.screen.width}×${device.screen.height} @${device.pixelRatio}x`,
      )
    }
    break
  }
  default:
    console.log(HELP)
    process.exitCode = command === undefined || values.help ? 0 : 1
}
