import { type ChildProcess, spawn } from 'node:child_process'
import { watch } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { DEVICES } from '../src/devices/catalog.ts'
import { diagnose, printDiagnosis } from '../src/node/doctor.ts'
import { CONTROL_PATH, type ControlCommand } from '../src/node/control.ts'
import { loadConfig } from '../src/node/config.ts'
import { isCliError, logsCommand, waitCommand } from '../src/node/events/cli.ts'
import { DEFAULT_PORT, loadContext, runDevServer } from '../src/node/server.ts'
import { buildStatic } from '../src/node/build.ts'

const HELP = `web-sim — a React Native device simulator in a Chrome tab

Usage: web-sim <command> [options]

Commands:
  dev              Start the simulator for the app in the current directory
    --port <n>       Port (default 5310, or 'port' in web-sim.config.ts)
    --host <address> Listen on this address: 0.0.0.0 for every interface (default localhost, or 'host')
    --base <path>    Serve under this path, for a proxy that forwards one path prefix: /p/abc/ ('base')
    --allowed-hosts <names>
                     Comma-separated host names to answer besides localhost, such as the one a reverse proxy
                     forwards ('allowedHosts'). A leading dot allows a domain's subdomains: .example.com
    --open           Open it in the browser
  build            Write the simulator and the app as a static site, which any static file server hosts
    --out <dir>      Where to write it, emptied first (default dist/web-sim)
    --device <id>    The device it opens on. Only that device's platform is built (default 'defaultDevice')
    --base <path>    The path it is hosted under (default /, or 'base')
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
                     web-sim set sim device=iphone-resizable width=430 height=700
  run <plugin> <action> [json]
                   Run a plugin's action: web-sim run battery animate '{"to":0.05,"seconds":5}'
                     web-sim run clock set '{"time":"2026-12-25T08:00"}'
                     web-sim run clock advance '{"hours":1}'
    --port <n>       The dev server's port

The event log (kept by the dev server, also after the tab closes):
  logs [kind...]   The newest events. A kind is a glob: network (network.*), 'ui.dialog.*', console, '*.state'.
                   Without a kind, debug events (state changes, console.debug) are left out.
    --level <l>      The lowest level: debug, info, warn, error
    --since <t>      An event id, a time back from now (30s, 5m, 2h), or now (also --until)
    --run <r>        current, previous, or a run's number (each app launch or reload is a run)
    --actor <a>      app, user, cli, system (comma-separated)
    --span <s>       One request, dialog, command or action, and what it caused
    --where <cond>   path<op>value on the event's data, repeatable: --where 'status>=400' --where url~/api
                     (operators = != > >= < <= ~)
    --text <t>       Text in the summary or the data
    --limit <n>      How many, newest last (default 50)
    -f, --follow     Keep printing new events
    --json           One JSON event per line
    --kinds          The kinds seen so far, with counts
    --clear          Empty the log
  wait <kind>      Wait for a matching event, print it and exit 0; exit 1 at the timeout. Takes the same filters,
                   and also an event that came since the last CLI command, so this holds even if the banner won:
                     web-sim run notifications push '{"title":"Hi"}' && web-sim wait ui.banner.shown
    --timeout <t>    Default 10s
    --since now      Only events from now on

Options:
  --root <dir>     The app's directory (default: the current directory)
  -h, --help       Show this help
`

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string' },
    host: { type: 'string' },
    'allowed-hosts': { type: 'string' },
    base: { type: 'string' },
    out: { type: 'string' },
    device: { type: 'string' },
    open: { type: 'boolean' },
    all: { type: 'boolean' },
    root: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
    level: { type: 'string' },
    since: { type: 'string' },
    until: { type: 'string' },
    run: { type: 'string' },
    actor: { type: 'string' },
    span: { type: 'string' },
    where: { type: 'string', multiple: true },
    text: { type: 'string' },
    limit: { type: 'string' },
    json: { type: 'boolean' },
    follow: { type: 'boolean', short: 'f' },
    kinds: { type: 'boolean' },
    clear: { type: 'boolean' },
    timeout: { type: 'string' },
  },
})

const root = path.resolve(values.root ?? process.cwd())
const [command] = positionals

switch (command) {
  case 'dev': {
    const port = values.port === undefined ? undefined : Number(values.port)
    if (process.env.WEB_SIM_SERVER !== '1') {
      // The server runs in a child process, started again when web-sim's own code changes: Node can't reload modules
      // it has loaded, and a server left running across an edit to web-sim would mix old code with new files.
      superviseServer()
    } else {
      await runDevServer(root, {
        port,
        host: values.host,
        allowedHosts: values['allowed-hosts']?.split(',').map((name) => name.trim()).filter((name) => name !== ''),
        base: values.base,
      })
    }
    if (values.open && process.env.WEB_SIM_SERVER !== '1') {
      const { exec } = await import('node:child_process')
      exec(`open http://localhost:${port ?? 5310}/`)
    }
    break
  }
  case 'build':
    await buildStatic(root, { out: values.out ?? path.join('dist', 'web-sim'), device: values.device, base: values.base })
    break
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
  case 'logs':
  case 'wait':
    try {
      const base = `http://localhost:${await devServerPort()}`
      if (command === 'logs') {
        await logsCommand(base, positionals.slice(1), values)
      } else if (!(await waitCommand(base, positionals.slice(1), values))) {
        process.exitCode = 1
      }
    } catch (error) {
      if (!isCliError(error)) {
        throw error
      }
      fail(error.message)
    }
    break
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

/** The dev server's port: --port, else the config's, else the default. */
async function devServerPort(): Promise<number> {
  return values.port !== undefined ? Number(values.port) : ((await loadConfig(root)).config.port ?? DEFAULT_PORT)
}

/** Sends a command to the dev server, which relays it to the simulator tab, and prints the answer as JSON. */

async function control(command: ControlCommand): Promise<void> {
  const serverPort = await devServerPort()
  let response: Response
  try {
    response = await fetch(`http://localhost:${serverPort}${CONTROL_PATH}`, { method: 'POST', body: JSON.stringify(command) })
  } catch {
    fail(`No web-sim dev server on port ${serverPort}. Start one with 'web-sim dev', or pass --port.`)
  }
  const reply = (await response.json()) as { ok: boolean; result?: unknown; error?: string }
  if (!reply.ok) {
    fail(reply.error ?? 'failed')
  }
  console.log(JSON.stringify(reply.result, null, 2))
}

/** Runs `web-sim dev` in a child process, and runs it again when web-sim's Node code (`src/node`, `src/devices`) changes. */
function superviseServer(): void {
  const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  let child: ChildProcess | null = null
  const start = () => {
    child = spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], {
      stdio: 'inherit',
      env: { ...process.env, WEB_SIM_SERVER: '1' },
    })
    child.on('exit', (code, signal) => {
      if (signal === null && !restarting) {
        process.exit(code ?? 0)
      }
    })
  }
  let restarting = false
  let timer: NodeJS.Timeout | undefined
  const restart = (file: string) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      console.log(`\x1b[36mweb-sim\x1b[0m ${file} changed, starting the server again`)
      restarting = true
      const running = child
      if (running === null || running.exitCode !== null) {
        restarting = false
        start()
        return
      }
      running.once('exit', () => {
        restarting = false
        start()
      })
      running.kill()
    }, 200)
  }
  for (const dir of ['src/node', 'src/devices']) {
    watch(path.join(packageRoot, dir), { recursive: true }, (_, file) => restart(path.join(dir, file ?? '')))
  }
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => {
      child?.kill(signal)
      process.exit(0)
    })
  }
  start()
}
