#!/usr/bin/env node
// web-sim's Node code is TypeScript, run as it is. Node strips types itself, except from files under node_modules,
// which is where an installed web-sim lives (`pnpm dlx`, `pnpm add -D`): there, this strips them. It also lets a
// project's `web-sim.config.ts` and overrides import `web-sim` without installing it, as with `pnpm dlx`.
import { readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../', import.meta.url)
const { name } = JSON.parse(readFileSync(new URL('package.json', ROOT), 'utf8'))
const INSTALLED = fileURLToPath(ROOT).split(/[\\/]/).includes('node_modules')
const SELF = new URL('package.json', ROOT).href
const NAMES = [...new Set([name, 'web-sim'])]

let transformSync
if (INSTALLED) {
  ;({ transformSync } = await import('esbuild'))
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    // `web-sim` and `web-sim/...` are this copy of web-sim, whatever the package is published as.
    const own = NAMES.find((pkg) => specifier === pkg || specifier.startsWith(`${pkg}/`))
    if (own !== undefined) {
      return nextResolve(name + specifier.slice(own.length), { ...context, parentURL: SELF })
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (INSTALLED && url.startsWith(ROOT.href) && /\.m?ts(\?|$)/.test(url)) {
      const file = fileURLToPath(url.split('?')[0])
      const { code } = transformSync(readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm', sourcefile: file, sourcemap: 'inline' })
      return { format: 'module', source: code, shortCircuit: true }
    }
    return nextLoad(url, context)
  },
})

await import('./cli.ts')
