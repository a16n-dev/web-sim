import type { IncomingMessage } from 'node:http'
import type { Plugin } from 'vite'

/**
 * A command for the open simulator tab, from the CLI or a test.
 *
 * - `state`: the simulator's state, and each plugin's (or one plugin's).
 * - `set`: changes a plugin's state. Plugin `sim` is the simulator itself: `device`, `orientation`, `appearance`.
 * - `run`: runs a plugin's action.
 * - `plugins`: the loaded plugins, with their actions.
 */
export type ControlCommand =
  | { type: 'state'; plugin?: string }
  | { type: 'set'; plugin: string; patch: Record<string, unknown> }
  | { type: 'run'; plugin: string; action: string; args?: unknown }
  | { type: 'plugins' }

export type ControlReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

export const CONTROL_PATH = '/__web-sim/control'
const TIMEOUT_MS = 5000

/**
 * Relays commands posted to `/__web-sim/control` to the simulator tab over Vite's websocket, and answers with the
 * first tab's reply. The tab holds all the state, so with no tab open there is nothing to answer.
 */
export function controlChannel(): Plugin {
  return {
    name: 'web-sim:control',
    configureServer(server) {
      let nextId = 1
      const pending = new Map<number, (reply: ControlReply) => void>()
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
        const reply = await new Promise<ControlReply>((resolve) => {
          const timer = setTimeout(() => {
            pending.delete(id)
            resolve({ id, ok: false, error: 'No simulator tab answered. Open the simulator in Chrome first.' })
          }, TIMEOUT_MS)
          pending.set(id, (answer) => {
            clearTimeout(timer)
            resolve(answer)
          })
          server.ws.send('web-sim:control', { id, command })
        })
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
