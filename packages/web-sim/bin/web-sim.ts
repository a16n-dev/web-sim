#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { DEVICES } from '../src/devices/catalog.ts'
import { diagnose, printDiagnosis } from '../src/node/doctor.ts'
import { CONTROL_PATH, type ControlCommand } from '../src/node/control.ts'
import { loadConfig } from '../src/node/config.ts'
import { DEFAULT_PORT, loadContext, runDevServer } from '../src/node/server.ts'

const HELP = `web-sim — a React Native device simulator in a Chrome tab

Usage: web-sim <command> [options]

Commands:
  dev              Start the simulator for the app in the current directory
    --port <n>       Port (default 5310, or 'port' in web-sim.config.ts)
    --open           Open it in the browser
  doctor           How each dependency runs in the simulator
    --all            Include plain JS packages
  devices          List the built-in devices

Controlling the open simulator tab (the dev server must be running):
  plugins          The loaded plugins, their actions and state
  state [plugin]   The simulator's state, or one plugin's ('sim' is the simulator itself)
  set <plugin> key=value...
                   Change a plugin's state. Values are JSON when they parse, else strings:
                     web-sim set battery level=0.15 power=charging
                     web-sim set sim device=pixel-9 appearance=dark
  run <plugin> <action> [json]
                   Run a plugin's action: web-sim run battery animate '{"to":0.05,"seconds":5}'
    --port <n>       The dev server's port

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
  case 'plugins':
    await control({ type: 'plugins' })
    break
  case 'state':
    await control({ type: 'state', plugin: positionals[1] })
    break
  case 'set': {
    const [, plugin, ...pairs] = positionals
    if (plugin === undefined || pairs.length === 0) {
      fail('Usage: web-sim set <plugin> key=value...')
    }
    const patch = Object.fromEntries(
      pairs.map((pair) => {
        const at = pair.indexOf('=')
        if (at < 1) {
          fail(`'${pair}' is not key=value`)
        }
        return [pair.slice(0, at), parseValue(pair.slice(at + 1))]
      }),
    )
    await control({ type: 'set', plugin, patch })
    break
  }
  case 'run': {
    const [, plugin, action, args] = positionals
    if (plugin === undefined || action === undefined) {
      fail('Usage: web-sim run <plugin> <action> [json]')
    }
    await control({ type: 'run', plugin, action, args: args === undefined ? undefined : parseValue(args) })
    break
  }
  default:
    console.log(HELP)
    process.exitCode = command === undefined || values.help ? 0 : 1
}

function parseValue(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** Sends a command to the dev server, which relays it to the simulator tab, and prints the answer as JSON. */
async function control(command: ControlCommand): Promise<void> {
  const port = values.port !== undefined ? Number(values.port) : ((await loadConfig(root)).config.port ?? DEFAULT_PORT)
  let response: Response
  try {
    response = await fetch(`http://localhost:${port}${CONTROL_PATH}`, { method: 'POST', body: JSON.stringify(command) })
  } catch {
    fail(`No web-sim dev server on port ${port}. Start one with 'web-sim dev', or pass --port.`)
  }
  const reply = (await response.json()) as { ok: boolean; result?: unknown; error?: string }
  if (!reply.ok) {
    fail(reply.error ?? 'failed')
  }
  console.log(JSON.stringify(reply.result, null, 2))
}
