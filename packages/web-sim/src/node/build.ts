import { readFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { transform } from 'esbuild'
import { build, type InlineConfig, mergeConfig, type Plugin } from 'vite'
import { DEFAULT_DEVICE_ID, DEVICES } from '../devices/catalog.ts'
import { appPage, assetRequires } from './appSource.ts'
import { ORIGINAL, overridesPlugin, STUB_FACTORY } from './overrides/plugin.ts'
import { appResolve, babelPluginsFor, loadContext, normalizeBase, sourceDefines } from './server.ts'
import { loadWorklets, workletsPlugin } from './worklets.ts'

export type BuildOptions = {
  /** The directory the site is written to, emptied first. */
  out: string
  /** The device the site opens on. Its platform is the only one the build resolves app files for. */
  device?: string
  /** The path the site is hosted under. */
  base?: string
}

/**
 * Writes the simulator and the app as a static site: one `index.html` and its assets, which any static file server
 * hosts with no dev server behind it. It is the dev server's simulator for one platform, frozen: the app's code is
 * resolved, overridden and compiled as `web-sim dev` does, in development mode, so it draws and behaves the same.
 *
 * What needs the dev server is left out. The app's requests to other servers go straight from the browser, so they
 * need the server's CORS headers. There is no event log, no CLI control and no cookie jar, and a WebView shows
 * nothing, since its page runs in the dev server's Chrome. Devices of the other platform aren't offered.
 */
export async function buildStatic(projectRoot: string, options: BuildOptions): Promise<void> {
  const context = await loadContext(projectRoot)
  const { project, registry, scope, plugins } = context
  const { config } = project
  const base = normalizeBase(options.base ?? config.base)
  const devices = [...DEVICES, ...(config.devices ?? [])]
  const deviceId = options.device ?? config.defaultDevice ?? DEFAULT_DEVICE_ID
  const device = devices.find((candidate) => candidate.id === deviceId)
  if (device === undefined) {
    throw new Error(`web-sim: no device '${deviceId}'. 'web-sim devices' lists them.`)
  }
  scope.platform = device.platform
  registry.onWarning = (warning) => console.warn(`\x1b[33mweb-sim\x1b[0m ${warning.message}`)
  const worklets = loadWorklets(project.root)
  const babelPlugins = babelPluginsFor(context, worklets)
  const out = path.resolve(projectRoot, options.out)
  // The directory is emptied first, so it can't be the app, or hold it.
  if (!path.relative(out, project.root).startsWith('..')) {
    throw new Error(`web-sim: --out ${options.out} holds the app itself. Build into a directory of its own.`)
  }

  const vite: InlineConfig = {
    configFile: false,
    root: project.root,
    base,
    mode: 'development',
    clearScreen: false,
    plugins: [
      appPage(project, { devices: devices.filter((candidate) => candidate.platform === device.platform), defaultDevice: device.id, plugins }),
      ...plugins.flatMap((plugin) => plugin.vite ?? []),
      scope.vitePlugin(),
      originalsInBuild(),
      overridesPlugin(registry),
      workletsPlugin(worklets),
      assetRequires(scope),
      dependencySources(),
      nodeBuiltins(),
      react({
        babel: (id) => ({ plugins: babelPlugins(id.split('?')[0]) }) as never,
      }),
    ],
    define: {
      ...sourceDefines(project, base),
      __WEB_SIM_PROXY__: 'false',
      __WEB_SIM_STATIC__: 'true',
    },
    resolve: appResolve(project),
    build: {
      outDir: out,
      emptyOutDir: true,
      // Not the app's own `index.html`, if it has one: the plugin above gives the simulator's page at this path.
      rollupOptions: { input: path.join(project.root, 'index.html') },
      // An app's bundle is large and is meant to be; the warning would only repeat it.
      chunkSizeWarningLimit: 100_000,
      commonjsOptions: { transformMixedEsModules: true },
    },
  }
  await build(config.vite ? mergeConfig(vite, config.vite) : vite)
  console.log(`\n  \x1b[1mweb-sim\x1b[0m  ${project.name} on ${device.label}, for ${base}, in ${path.relative(process.cwd(), out) || '.'}\n`)
}

/**
 * What the dev server's pre-bundle (esbuild) takes from dependencies and Rollup doesn't: JSX in `.js` files, which
 * React Native libraries ship, and a module that imports with `import` and exports with `module.exports`, which
 * Metro allows (`@react-native/assets-registry`). JSX is compiled, and such a module becomes CommonJS throughout,
 * which Rollup's CommonJS plugin converts.
 */
function dependencySources(): Plugin {
  return {
    name: 'web-sim:dependency-sources',
    enforce: 'pre',
    async transform(code, id) {
      const file = id.split('?')[0]
      if (!file.includes(`${path.sep}node_modules${path.sep}`) || !/\.m?js$/.test(file)) {
        return null
      }
      const mixed = /^\s*(import|export)\s/m.test(code) && /\bmodule\.exports\b|\bexports\.\w+\s*=/.test(code)
      if (!mixed && !/<[A-Za-z>]/.test(code)) {
        return null
      }
      const result = await transform(code, { loader: 'jsx', jsx: 'automatic', sourcefile: file, ...(mixed ? { format: 'cjs' as const } : {}) })
      return { code: result.code, map: null }
    },
  }
}

/** What a replaced file's original is called beside it: `NativeStackView.js` is `NativeStackView.web-sim-original.js`. */
const ORIGINAL_SUFFIX = '.web-sim-original'

/**
 * `web-sim:original` imports the file an override replaces. The dev server compiles it as an ES module, which most
 * are. In a build it may be CommonJS (expo-router's are), which Rollup's CommonJS plugin converts, but only in a file
 * of its own with a `.js` extension, not a virtual module: so the original is named as a file beside the replacement.
 */
function originalsInBuild(): Plugin {
  const originals = new Map<string, string>()
  return {
    name: 'web-sim:originals-in-build',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source !== ORIGINAL || importer === undefined) {
        return null
      }
      const file = importer.split('?')[0]
      const extension = path.extname(file)
      const original = file.slice(0, -extension.length) + ORIGINAL_SUFFIX + extension
      originals.set(original, file)
      return original
    },
    load(id) {
      const file = originals.get(id)
      return file === undefined ? null : readFileSync(file, 'utf8')
    },
  }
}

const BUILTIN_PREFIX = '\0web-sim-node-builtin:'

/**
 * Some libraries import Node's modules for server rendering only (expo-font's `node:async_hooks`). The dev server's
 * pre-bundle gives them an empty module, whose names read as undefined; Rollup refuses a name the module doesn't
 * export. They get a stub here, whose every name is a stub too.
 */
function nodeBuiltins(): Plugin {
  return {
    name: 'web-sim:node-builtins',
    enforce: 'pre',
    resolveId(source) {
      return source.startsWith('node:') || builtinModules.includes(source) ? BUILTIN_PREFIX + source : null
    },
    load(id) {
      if (!id.startsWith(BUILTIN_PREFIX)) {
        return null
      }
      return { code: `${STUB_FACTORY}\nexport default createStub(${JSON.stringify(id.slice(BUILTIN_PREFIX.length))});`, syntheticNamedExports: true }
    },
  }
}
