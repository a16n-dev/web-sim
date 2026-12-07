import type { IncomingMessage } from 'node:http'
import type { Plugin, WebSocketClient } from 'vite'
import type { EventStore } from './events/store.ts'

/**
 * A command for the open simulator tab, from the CLI or a test.
 *
 * - `state`: the simulator's state, and each plugin's (or one plugin's).
 * - `set`: changes a plugin's state. Plugin `sim` is the simulator itself: `device`, `orientation`, `appearance`.
 * - `run`: runs a plugin's action.
 * - `plugins`: the loaded plugins, with their actions.
 * - `screenshot`: the phone as a PNG at the device's pixel ratio, base64 in `png`: in its frame, or with `frame: false`
 *   the screen alone.
 */
export type ControlCommand =
  | { type: 'state'; plugin?: string }
  | { type: 'set'; plugin: string; patch: Record<string, unknown> }
  | { type: 'run'; plugin: string; action: string; args?: unknown }
  | { type: 'plugins' }
  | { type: 'screenshot'; frame?: boolean }

export type ScreenshotResult = { png: string; width: number; height: number; pixelRatio: number; device: string; frame: boolean }

export type ControlReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

export const CONTROL_PATH = '/__web-sim/control'
const TIMEOUT_MS = 5000
/** A screenshot inlines the app's fonts and images first, which can take a while on a cold cache. */
const SCREENSHOT_TIMEOUT_MS = 30_000

/** `screenshot-iphone-17-pro-2026-12-07-142301.png`, the CLI's default name too. */
export function screenshotFileName(deviceId: string, at = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
  return `screenshot-${deviceId}-${date}-${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}.png`
}

/** The command as you would type it: `web-sim set battery level=0.15`. */
export function describeCommand(command: ControlCommand): string {
  switch (command.type) {
    case 'plugins':
      return 'web-sim plugins'
    case 'state':
      return `web-sim state${command.plugin === undefined ? '' : ` ${command.plugin}`}`
    case 'set':
      return `web-sim set ${command.plugin} ${Object.entries(command.patch)
        .map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`)
        .join(' ')}`
    case 'screenshot':
      return `web-sim screenshot${command.frame === false ? ' --frameless' : ''}`
    case 'run':
      return `web-sim run ${command.plugin} ${command.action}${command.args === undefined ? '' : ` ${JSON.stringify(command.args)}`}`
  }
}

/** A value for the log, or a note of its size when it is too big to keep. */
function capped(value: unknown, max = 4096): unknown {
  const text = JSON.stringify(value)
  return text === undefined || text.length <= max ? value : `<${Math.round(text.length / 1024)} KB>`
}

/**
 * Relays commands posted to `/__web-sim/control` to a simulator tab over Vite's websocket, and answers with its reply.
 * The tab holds all the state, so with no tab open there is nothing to answer. Each command goes to one tab, the one
 * used last, so it runs once however many are open; it goes to all only before any tab has said which it is.
 *
 * Each command is logged here, once, as `cli.command` (its span is `cli-<n>`, which the tab puts as the `cause` of
 * what the command changes), then `cli.result` or `cli.failed`. Commands that only read are logged at debug level.
 */
export function controlChannel(events?: EventStore): Plugin {
  return {
    name: 'web-sim:control',
    configureServer(server) {
      let nextId = 1
      const pending = new Map<number, (reply: ControlReply) => void>()
      const shells = new Map<string, { client: WebSocketClient; at: number }>()
      server.ws.on('web-sim:shell', (data: { tab: string }, client) => {
        if (typeof data?.tab === 'string') {
          shells.set(data.tab, { client, at: Date.now() })
        }
      })
      /** The tab used last whose socket is still open. */
      const target = (): WebSocketClient | undefined => {
        let best: { client: WebSocketClient; at: number } | undefined
        for (const [tab, shell] of shells) {
          if (shell.client.socket.readyState !== 1) {
            shells.delete(tab)
          } else if (best === undefined || shell.at > best.at) {
            best = shell
          }
        }
        return best?.client
      }
      server.ws.on('web-sim:control-reply', (reply: ControlReply) => {
        pending.get(reply.id)?.(reply)
        pending.delete(reply.id)
      })
      server.middlewares.use(CONTROL_PATH, async (req, res) => {
        res.setHeader('Content-Type', 'application/json')
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end(JSON.stringify({ ok: false, error: 'POST a command' }))
          return
        }
        let command: ControlCommand
        try {
          command = JSON.parse(await body(req)) as ControlCommand
        } catch {
          res.statusCode = 400
          res.end(JSON.stringify({ ok: false, error: 'The body must be a JSON command' }))
          return
        }
        const id = nextId++
        const span = `cli-${id}-${Date.now().toString(36)}`
        const readOnly = command.type === 'state' || command.type === 'plugins' || command.type === 'screenshot'
        events?.add({
          kind: 'cli.command',
          level: readOnly ? 'debug' : 'info',
          actor: 'cli',
          span,
          summary: describeCommand(command),
          data: { command },
        })
        const reply = await new Promise<ControlReply>((resolve) => {
          const timer = setTimeout(() => {
            pending.delete(id)
            resolve({ id, ok: false, error: 'No simulator tab answered. Open the simulator in Chrome first.' })
          }, command.type === 'screenshot' ? SCREENSHOT_TIMEOUT_MS : TIMEOUT_MS)
          pending.set(id, (answer) => {
            clearTimeout(timer)
            resolve(answer)
          })
          const message = { id, command, cause: span }
          const client = target()
          if (client !== undefined) {
            client.send('web-sim:control', message)
          } else {
            server.ws.send('web-sim:control', message)
          }
        })
        events?.add(
          reply.ok
            ? { kind: 'cli.result', level: 'debug', actor: 'cli', span, summary: `${describeCommand(command)}: ok`, data: { result: capped(reply.result) } }
            : { kind: 'cli.failed', level: 'error', actor: 'cli', span, summary: `${describeCommand(command)}: ${reply.error}`, data: { error: reply.error } },
        )
        res.statusCode = reply.ok ? 200 : 422
        res.end(JSON.stringify(reply))
      })
    },
  }
}

function body(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk: Buffer) => (data += chunk.toString()))
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}
