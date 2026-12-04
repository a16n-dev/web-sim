import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { InlineConfig } from 'vite'
import type { Device } from '../devices/types.ts'
import type { PackageOverrides } from './overrides/define.ts'
import type { WebSimPlugin } from './plugins.ts'
import { findPackage } from './overrides/packages.ts'

export type WebSimConfig = {
  /** The expo-router routes directory. Found on its own: `src/app` or `app`. */
  appRoot?: string
  /**
   * For apps without expo-router: the module that registers the app (with `registerRootComponent` or
   * `AppRegistry.registerComponent`), or default-exports its root component.
   */
  entry?: string
  /** The project's own overrides, one folder per package with an `overrides.ts`. Default `web-sim/overrides`. */
  overridesDir?: string
  /** Installed native-only packages to replace with stubs, for any version. */
  stub?: string[]
  /**
   * Installed packages that see the simulated device's platform (`Platform.OS` is `ios` or `android`), for any
   * version: the project's own packages in a monorepo, or a library whose platform branches are look and feel. They
   * still load their web files. See `platform` on an override rule to do this for one range of versions.
   */
  devicePlatform?: string[]
  /** Overrides written inline instead of in `overridesDir`. */
  overrides?: PackageOverrides[]
  /** Plugins, added to the built-in ones; one with a built-in plugin's name replaces it. */
  plugins?: WebSimPlugin[]
  /** Built-in plugins to leave out, by name. */
  disablePlugins?: string[]
  /** More devices, added to the built-in ones. */
  devices?: Device[]
  /** The device a new tab starts on. */
  defaultDevice?: string
  /**
   * Resolve app code as the device's platform would: `.ios.tsx` or `.android.tsx`, then `.native.tsx`, then `.tsx`,
   * before `.web.tsx`. Default true. Set false for apps whose web files are the ones to simulate.
   */
  resolveNativeFiles?: boolean
  /** Babel plugins for app code. web-sim adds the Worklets plugin when installed, for app and dependencies alike. */
  babelPlugins?: unknown[]
  port?: number
  /**
   * The address the dev server listens on, as Vite's `server.host`: `'0.0.0.0'` (or `true`) for every interface, so
   * another computer or a container's proxy reaches it. Default `localhost`, which only this computer reaches.
   */
  host?: string | boolean
  /**
   * The host names the dev server answers to besides `localhost` and IP addresses, as Vite's `server.allowedHosts`:
   * the name a reverse proxy forwards, or that another computer reaches this one by. Vite answers any other name with
   * 403, so that a web page can't reach the server by pointing its own name at this computer. `'.example.com'`
   * allows the domain and its subdomains, and `true` allows any name.
   */
  allowedHosts?: string[] | true
  /**
   * The path the simulator is served under, as Vite's `base`, for a reverse proxy that forwards one path prefix to
   * it: `/p/abc/` serves the simulator at `/p/abc/`, and the app's routes are under it. Default `/`.
   */
  base?: string
  /**
   * Send the app's cross-origin requests through the dev server, as a phone sends them: no CORS, no `Origin`, the
   * headers the app sets, a cookie jar, and `Set-Cookie` readable. Default true.
   */
  proxy?: boolean
  /** Merged into the Vite config. */
  vite?: InlineConfig
}

export function defineConfig(config: WebSimConfig): WebSimConfig {
  return config
}

const CONFIG_FILES = ['web-sim.config.ts', 'web-sim.config.mts', 'web-sim.config.js', 'web-sim.config.mjs']

export async function loadConfig(projectRoot: string): Promise<{ config: WebSimConfig; file: string | null }> {
  for (const name of CONFIG_FILES) {
    const file = path.join(projectRoot, name)
    if (existsSync(file)) {
      const module = (await import(`${pathToFileURL(file).href}?t=${Date.now()}`)) as { default?: WebSimConfig }
      return { config: module.default ?? {}, file }
    }
  }
  return { config: {}, file: null }
}

export type Project = {
  root: string
  name: string
  config: WebSimConfig
  configFile: string | null
  /** The routes directory, relative to the root with a leading slash, when the app uses expo-router. */
  routesDir: string | null
  /** The entry module, root-relative, when it does not. */
  entry: string | null
  /** tsconfig `paths`, as Vite aliases. */
  aliases: { find: RegExp; replacement: string }[]
  /** `EXPO_PUBLIC_` variables from the project's `.env` files. */
  env: Record<string, string>
}

export async function loadProject(root: string): Promise<Project> {
  const { config, file } = await loadConfig(root)
  const packageJson = readJson(path.join(root, 'package.json')) ?? {}
  const hasRouter = findPackage('expo-router', root) !== null
  let routesDir: string | null = null
  let entry: string | null = null
  if (config.entry !== undefined) {
    entry = `/${path.relative(root, path.resolve(root, config.entry))}`
  } else if (config.appRoot !== undefined) {
    routesDir = `/${path.relative(root, path.resolve(root, config.appRoot))}`
  } else if (hasRouter) {
    routesDir = ['src/app', 'app'].map((dir) => `/${dir}`).find((dir) => existsSync(path.join(root, dir))) ?? null
  }
  if (routesDir === null && entry === null) {
    const main = typeof packageJson.main === 'string' && !packageJson.main.startsWith('expo-router') ? packageJson.main : null
    const candidate = [main, 'index.tsx', 'index.ts', 'index.js', 'App.tsx', 'App.js']
      .filter((name): name is string => name !== null)
      .find((name) => existsSync(path.join(root, name)))
    if (candidate === undefined) {
      throw new Error(`web-sim: no expo-router app directory or entry file found in ${root}. Set 'entry' in web-sim.config.ts.`)
    }
    entry = `/${candidate}`
  }
  return {
    root,
    name: typeof packageJson.name === 'string' ? packageJson.name : path.basename(root),
    config,
    configFile: file,
    routesDir,
    entry,
    aliases: tsconfigAliases(root),
    env: expoPublicEnv(root),
  }
}

function readJson(file: string): Record<string, unknown> | null {
  if (!existsSync(file)) {
    return null
  }
  const text = readFileSync(file, 'utf8')
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    // tsconfig files allow comments and trailing commas.
    const stripped = text
      .replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, string: string | undefined) => string ?? '')
      .replace(/,(\s*[}\]])/g, '$1')
    return JSON.parse(stripped) as Record<string, unknown>
  }
}

/**
 * tsconfig `paths` as aliases, most specific first, so `@/assets/*` wins over `@/*`.
 */
function tsconfigAliases(root: string): { find: RegExp; replacement: string }[] {
  const tsconfig = readJson(path.join(root, 'tsconfig.json'))
  const options = (tsconfig?.compilerOptions ?? {}) as { paths?: Record<string, string[]>; baseUrl?: string }
  const base = path.resolve(root, options.baseUrl ?? '.')
  return Object.entries(options.paths ?? {})
    .filter(([, targets]) => targets.length > 0)
    .sort(([a], [b]) => b.length - a.length)
    .map(([pattern, [target]]) => {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
      if (pattern.endsWith('/*')) {
        return {
          find: new RegExp(`^${escaped.slice(0, -2)}/(.*)$`),
          replacement: `${path.join(base, target.slice(0, -2))}/$1`,
        }
      }
      return { find: new RegExp(`^${escaped}$`), replacement: path.join(base, target) }
    })
}

function expoPublicEnv(root: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const name of ['.env', '.env.development', '.env.local', '.env.development.local']) {
    const file = path.join(root, name)
    if (!existsSync(file)) {
      continue
    }
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const match = /^\s*(EXPO_PUBLIC_[A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
      if (match !== null) {
        env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
      }
    }
  }
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('EXPO_PUBLIC_') && value !== undefined) {
      env[key] = value
    }
  }
  return env
}
