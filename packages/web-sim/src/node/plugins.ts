import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin as VitePlugin } from 'vite'
import { findPackage } from './overrides/packages.ts'

/**
 * A web-sim plugin: what it simulates, as overrides for the app's packages and a module for the shell with its state,
 * panel and actions. Paths are relative to the file the plugin is defined in, or absolute.
 *
 * ```ts
 * export default definePlugin({
 *   name: 'location',
 *   packages: ['expo-location'],
 *   overrides: './overrides',
 *   shell: './shell.tsx',
 * })
 * ```
 */
export type WebSimPlugin = {
  name: string
  /** The packages it simulates. Its panel shows when the app has one installed; without any, always. */
  packages?: string[]
  /** A folder of overrides, one folder per package with an `overrides.ts`. */
  overrides?: string
  /** A module that default-exports `defineShellPlugin(...)` from `web-sim/shell`. */
  shell?: string
  /**
   * A module run in the app's window before the app, for what no package override reaches: `fetch`, timers, globals.
   * It talks to the shell through `plugin(id)` from `web-sim/runtime`.
   */
  app?: string
  /** More Vite plugins, for what overrides cannot do. */
  vite?: VitePlugin[]
}

export function definePlugin(plugin: WebSimPlugin): WebSimPlugin {
  return plugin
}

export type LoadedPlugin = WebSimPlugin & {
  origin: 'built-in' | 'config'
  /** Whether the app uses it: no `packages`, or one of them installed. */
  active: boolean
  overridesDir: string | null
  shellFile: string | null
  appFile: string | null
  /** The plugin's own folder, watched for changes. Null for plugins defined inline in the config. */
  dir: string | null
}

export const PLUGIN_FILE = 'plugin.ts'

/**
 * The built-in plugins (one folder each in `builtInDir`, with a `plugin.ts`), then the config's, which replace
 * built-in ones of the same name. `disabled` names plugins to leave out.
 */
export async function loadPlugins(options: {
  projectRoot: string
  builtInDir: string
  configured: WebSimPlugin[]
  configFile: string | null
  disabled: string[]
}): Promise<LoadedPlugin[]> {
  const { projectRoot, builtInDir, configured, configFile, disabled } = options
  const byName = new Map<string, LoadedPlugin>()
  const add = (plugin: WebSimPlugin, origin: LoadedPlugin['origin'], base: string, dir: string | null) => {
    const resolve = (file: string | undefined) => (file === undefined ? null : path.resolve(base, file))
    byName.set(plugin.name, {
      ...plugin,
      origin,
      active: plugin.packages === undefined || plugin.packages.length === 0 || plugin.packages.some((name) => findPackage(name, projectRoot) !== null),
      overridesDir: resolve(plugin.overrides),
      shellFile: resolve(plugin.shell),
      appFile: resolve(plugin.app),
      dir,
    })
  }
  if (existsSync(builtInDir)) {
    for (const entry of readdirSync(builtInDir).sort()) {
      const file = path.join(builtInDir, entry, PLUGIN_FILE)
      if (!existsSync(file)) {
        continue
      }
      // A query per load: the dev server reloads plugins in the same process, and Node caches modules by URL.
      const module = (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)) as { default?: WebSimPlugin }
      if (module.default === undefined || typeof module.default.name !== 'string') {
        throw new Error(`${file} must default-export definePlugin(...)`)
      }
      add(module.default, 'built-in', path.dirname(file), path.dirname(file))
    }
  }
  const configBase = configFile !== null ? path.dirname(configFile) : projectRoot
  for (const plugin of configured) {
    add(plugin, 'config', configBase, null)
  }
  return [...byName.values()].filter((plugin) => !disabled.includes(plugin.name))
}
