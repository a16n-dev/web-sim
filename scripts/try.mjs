/**
 * Drives a running simulator in headless Chrome, until the agent CLI is ported. From a fresh state each run.
 *
 *   node scripts/try.mjs <port> <device> <light|dark> <app path> '<steps>' [out dir]
 *
 * Steps, in order: {"wait": ms}, {"app": "#testID"} presses in the app, {"shell": "text"} presses system UI the
 * shell draws (alert buttons, permission prompts), {"shot": "name"} saves <out dir>/name.png, {"eval": "js"}
 * prints an expression evaluated in the app's frame, {"page": "name"} saves the whole window (with the panels; {"panels": true} opens every section),
 * {"control": {...}} posts a command to the control channel and prints the reply (see src/node/control.ts),
 * {"panel": "id"} scrolls a plugin's panel to the top of the side panel, {"shellEval": "js"} prints an expression
 * evaluated in the shell's window, {"fill": ["label", "text"]} types into a panel field.
 * {"key": "letter:h"} presses a key of the drawn keyboard by its id (plugins/keyboard/layouts),
 * {"click": "css"} presses shell UI by selector, {"device": "name"} saves just the drawn device, in either orientation, {"type": "text"} types on the computer's keyboard into whatever the app has focused.
 * SCHEME=dark in the environment sets the computer's colour scheme, which the shell's own UI follows.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const require = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../packages/web-sim/package.json'))
const { chromium } = require('playwright-core')
const [,, port, device, appearance, appPath, stepsJson, SP = process.cwd()] = process.argv
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1200, height: 1000 }, colorScheme: process.env.SCHEME ?? (appearance === 'dark' ? 'dark' : 'light') })
const logs = []
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) logs.push(`[error] ${m.text().slice(0, 300)}`) })
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message.slice(0, 300)}\n${(e.stack ?? "").split("\n").slice(1, 6).join("\n")}`))
await page.addInitScript(`if(!sessionStorage.getItem('init')){sessionStorage.setItem('init','1');localStorage.clear();localStorage.setItem('web-sim:panels-open','false');localStorage.setItem('web-sim:state', JSON.stringify({deviceId:'${device}',orientation:'portrait',appearance:'${appearance}'})); sessionStorage.setItem('web-sim:app-path','${appPath}')}`)
await page.goto(`http://localhost:${port}/`)
const app = () => page.frames().find((f) => f !== page.mainFrame())
// The shell draws the device with CSS zoom, which the point Playwright's own click() aims at leaves out, so it misses
// low on the screen. A press lands where the element is drawn, after scrolling it into view as a person would.
async function press(locator) {
  await locator.waitFor({ state: 'visible' })
  await locator.scrollIntoViewIfNeeded()
  const box = await locator.evaluate((element) => element.getBoundingClientRect().toJSON())
  const frame = await page.locator('.ws-app-frame').boundingBox()
  const scale = frame.width / (await app().evaluate(() => innerWidth))
  await page.mouse.click(frame.x + (box.x + box.width / 2) * scale, frame.y + (box.y + box.height / 2) * scale)
}
for (const step of JSON.parse(stepsJson)) {
  if (step.wait) await page.waitForTimeout(step.wait)
  if (step.app) { await press(app().locator(`[data-testid="${step.app.slice(1)}"]`).first()); await page.waitForTimeout(400) }
  if (step.tap) { await press(app().getByText(step.tap, { exact: true }).first()); await page.waitForTimeout(500) }
  if (step.drag) { const [x1, y1, x2, y2] = step.drag; await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(400) }
  if (step.dragFrom) { const b = await page.locator(step.dragFrom).first().boundingBox(); const [dx, dy] = step.by; const x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(400) }
  if (step.hover) { await page.locator(step.hover).first().hover(); await page.waitForTimeout(600) }
  if (step.shell) { await page.getByText(step.shell, { exact: true }).first().click(); await page.waitForTimeout(400) }
  if (step.shot) await page.screenshot({ path: `${SP}/${step.shot}.png`, clip: { x: 350, y: 52, width: 500, height: 948 } })
  if (step.page) await page.screenshot({ path: `${SP}/${step.page}.png` })
  if (step.panels !== undefined) { await page.evaluate((open) => localStorage.setItem('web-sim:panels-open', String(open)), step.panels); await page.reload(); await page.waitForTimeout(2500); const closed = page.locator('.ws-panel-title[aria-expanded="false"]'); while (await closed.count() > 0) await closed.first().click() }
  if (step.control) { const r = await fetch(`http://localhost:${port}/__web-sim/control`, { method: 'POST', body: JSON.stringify(step.control) }); console.log('control', JSON.stringify(step.control), '=>', JSON.stringify(await r.json())); await page.waitForTimeout(300) }
  if (step.panel) { await page.evaluate((id) => { const el = document.querySelector(`[data-plugin="${id}"]`); if (el) el.parentElement.scrollTop = el.offsetTop - el.parentElement.offsetTop }, step.panel); await page.waitForTimeout(200) }
  if (step.shellEval) console.log(step.shellEval, '=>', JSON.stringify(await page.evaluate(step.shellEval)))
  if (step.fill) { await page.getByLabel(step.fill[0], { exact: true }).first().fill(step.fill[1]); await page.waitForTimeout(200) }
  if (step.click) { await page.locator(step.click).first().click(); await page.waitForTimeout(300) }
  if (step.device) await page.locator('.ws-device-slot').screenshot({ path: `${SP}/${step.device}.png` })
  if (step.key) { await page.locator(`[data-key="${step.key}"]`).first().click(); await page.waitForTimeout(150) }
  if (step.type) { await page.keyboard.type(step.type, { delay: 40 }); await page.waitForTimeout(200) }
  if (step.eval) console.log(step.eval, '=>', JSON.stringify(await app().evaluate(step.eval)))
}
console.log(logs.join('\n'))
await browser.close()
