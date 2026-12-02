/**
 * Drives a running simulator in headless Chrome, until the agent CLI is ported. From a fresh state each run.
 *
 *   node scripts/try.mjs <port> <device> <light|dark> <app path> '<steps>' [out dir]
 *
 * Steps, in order: {"wait": ms}, {"app": "#testID"} presses in the app, {"shell": "text"} presses system UI the
 * shell draws (alert buttons, permission prompts), {"shot": "name"} saves <out dir>/name.png, {"eval": "js"}
 * prints an expression evaluated in the app's frame, {"page": "name"} saves the whole window (with the panels),
 * {"control": {...}} posts a command to the control channel and prints the reply (see src/node/control.ts),
 * {"key": "letter:h"} presses a key of the drawn keyboard by its id (plugins/keyboard/layouts),
 * {"click": "css"} presses shell UI by selector, {"device": "name"} saves just the drawn device, in either orientation, {"type": "text"} types on the computer's keyboard into whatever the app has focused.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../packages/web-sim/package.json'))
const { chromium } = require('playwright-core')
const [,, port, device, appearance, appPath, stepsJson, SP = process.cwd()] = process.argv
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 } })
const logs = []
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) logs.push(`[error] ${m.text().slice(0, 300)}`) })
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message.slice(0, 300)}`))
await page.addInitScript(`if(!sessionStorage.getItem('init')){sessionStorage.setItem('init','1');localStorage.clear();localStorage.setItem('web-sim:panels-open','false');localStorage.setItem('web-sim:state', JSON.stringify({deviceId:'${device}',orientation:'portrait',appearance:'${appearance}'})); sessionStorage.setItem('web-sim:app-path','${appPath}')}`)
await page.goto(`http://localhost:${port}/`)
const app = () => page.frames().find((f) => f !== page.mainFrame())
for (const step of JSON.parse(stepsJson)) {
  if (step.wait) await page.waitForTimeout(step.wait)
  if (step.app) { await app().locator(`[data-testid="${step.app.slice(1)}"]`).first().click(); await page.waitForTimeout(400) }
  if (step.tap) { await app().getByText(step.tap, { exact: true }).first().click(); await page.waitForTimeout(500) }
  if (step.shell) { await page.getByText(step.shell, { exact: true }).first().click(); await page.waitForTimeout(400) }
  if (step.shot) await page.screenshot({ path: `${SP}/${step.shot}.png`, clip: { x: 350, y: 52, width: 500, height: 948 } })
  if (step.page) await page.screenshot({ path: `${SP}/${step.page}.png` })
  if (step.panels !== undefined) { await page.evaluate((open) => localStorage.setItem('web-sim:panels-open', String(open)), step.panels); await page.reload(); await page.waitForTimeout(2500) }
  if (step.control) { const r = await fetch(`http://localhost:${port}/__web-sim/control`, { method: 'POST', body: JSON.stringify(step.control) }); console.log('control', JSON.stringify(step.control), '=>', JSON.stringify(await r.json())); await page.waitForTimeout(300) }
  if (step.click) { await page.locator(step.click).first().click(); await page.waitForTimeout(300) }
  if (step.device) await page.locator('.ws-device-slot').screenshot({ path: `${SP}/${step.device}.png` })
  if (step.key) { await page.locator(`[data-key="${step.key}"]`).first().click(); await page.waitForTimeout(150) }
  if (step.type) { await page.keyboard.type(step.type, { delay: 40 }); await page.waitForTimeout(200) }
  if (step.eval) console.log(step.eval, '=>', JSON.stringify(await app().evaluate(step.eval)))
}
console.log(logs.join('\n'))
await browser.close()
