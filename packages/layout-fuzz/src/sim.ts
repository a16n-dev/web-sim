/**
 * The simulator side: web-sim's dev server serving the fuzz app (`app/index.tsx`), and headless Chrome showing it on
 * a simulated iPhone. `run` draws one case in the app's frame and measures it.
 */
import { type ChildProcess, spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Frame as PageFrame, Page } from 'playwright-core'
import type { Measured } from './check.ts'
import type { Case, Node } from './tree.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BIN = path.join(ROOT, 'node_modules/web-sim/bin/web-sim.js')

export type Run = (c: Case, after: Node | undefined) => Promise<{ a: Measured; b?: Measured }>

/** One runner per page: each lays out one case at a time, and they run side by side. */
export type Sim = { runners: Run[]; close: () => Promise<void>; frames: PageFrame[] }

async function waitForServer(url: string, server: ChildProcess, output: () => string) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`web-sim dev exited:\n${output()}`)
    try {
      const response = await fetch(url, { headers: { accept: 'text/html' } })
      if (response.ok) return
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`web-sim dev did not start:\n${output()}`)
}

export async function startSim({ port, device, headed, pages = 1 }: { port: number; device: string; headed?: boolean; pages?: number }): Promise<Sim> {
  let log = ''
  const server = spawn(process.execPath, [BIN, 'dev', '--root', ROOT, '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] })
  server.stdout!.on('data', (chunk) => (log += chunk))
  server.stderr!.on('data', (chunk) => (log += chunk))
  let browser: Browser | undefined
  const close = async () => {
    await browser?.close().catch(() => {})
    server.kill()
  }
  try {
    await waitForServer(`http://localhost:${port}/`, server, () => log)
    const { chromium } = await import('playwright-core')
    browser = await chromium.launch({ channel: 'chrome', headless: !headed }).catch(() => chromium.launch({ headless: !headed }))
    const frames: PageFrame[] = []
    const open = async () => {
      const page: Page = await browser!.newPage({ viewport: { width: 1200, height: 1000 } })
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.addInitScript(`if (!sessionStorage.getItem('fuzz')) {
        sessionStorage.setItem('fuzz', '1')
        localStorage.clear()
        localStorage.setItem('web-sim:panels-open', 'false')
        localStorage.setItem('web-sim:state', JSON.stringify({ deviceId: ${JSON.stringify(device)}, orientation: 'portrait', appearance: 'light' }))
      }`)
      await page.goto(`http://localhost:${port}/`)
      const deadline = Date.now() + 60_000
      let app: PageFrame | undefined
      while (Date.now() < deadline) {
        app = page.frames().find((frame) => frame !== page.mainFrame())
        if (app !== undefined && (await app.evaluate(() => typeof window.__fuzz === 'object').catch(() => false))) break
        app = undefined
        await page.waitForTimeout(250)
      }
      if (app === undefined) throw new Error(`the fuzz app did not start: ${errors.join('\n')}\n${log}`)
      await app.locator('[data-testid="ready"]').waitFor({ state: 'attached', timeout: 30_000 })
      const frame = app
      frames.push(frame)
      const run: Run = (c, after) => frame.evaluate((input) => window.__fuzz.run(input), { width: c.width, height: c.height, root: c.root, after })
      return run
    }
    // The first page warms the dev server's transforms; the rest load from them.
    const first = await open()
    const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, open))
    return { runners: [first, ...rest], close, frames }
  } catch (error) {
    await close()
    throw error
  }
}

declare global {
  interface Window {
    __fuzz: { run: (c: { width: number; height: number; root: Node; after?: Node }) => Promise<{ a: Measured; b?: Measured }> }
  }
}
