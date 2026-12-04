import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { type Loader, type Plugin as EsbuildPlugin, transform } from 'esbuild'
import type { Plugin } from 'vite'
import { RUNTIME_ENTRY } from '../paths.ts'
import { devicePlatformSource } from './platformPatch.ts'
import { applyPatches, type FileOverride, type OverrideRegistry } from './registry.ts'
import type { Worklets } from '../worklets.ts'

export const ORIGINAL = 'web-sim:original'
const ORIGINAL_PREFIX = '\0web-sim-original:'

/**
 * Applies the overrides to dependencies as Vite pre-bundles them, which is where nearly all of a package's files are
 * loaded. The plugin is named after a hash of the overrides, because Vite keys the pre-bundle by esbuild plugin
 * names: an edited override then rebuilds it, and browsers fetch the new bundle. Worklets are compiled last, as
 * Metro compiles them in every dependency.
 */
export function overridesEsbuild(registry: OverrideRegistry, worklets: Worklets | null = null): EsbuildPlugin {
  return {
    name: `web-sim-overrides-${registry.hash()}${worklets === null ? '' : `-${worklets.key}`}`,
    setup(build) {
      build.onResolve({ filter: /^web-sim\/runtime$/ }, () => ({ path: RUNTIME_ENTRY }))
      build.onResolve({ filter: /^web-sim:original$/ }, ({ importer }) => ({
        path: importer,
        namespace: 'web-sim-original',
      }))
      // A replacement's relative imports find files beside it first (a plugin's shared modules), then the package's.
      build.onResolve({ filter: /^\.\.?\// }, ({ path: source, pluginData }) => {
        const own = typeof pluginData?.overrideFile === 'string' ? resolveBeside(pluginData.overrideFile, source) : null
        return own === null ? undefined : { path: own }
      })
      build.onLoad({ filter: /.*/, namespace: 'web-sim-original' }, ({ path: file }) => ({
        contents: readFileSync(file, 'utf8'),
        loader: loaderFor(file),
        resolveDir: path.dirname(file),
      }))
      build.onLoad({ filter: /[\\/]node_modules[\\/]/ }, async ({ path: file }) => {
        const override = registry.overrideForFile(file)
        const loaded = override === null ? undefined : loadOverride(file, override)
        if (!/\.[cm]?[jt]sx?$/.test(file) || (override !== null && override.kind !== 'patch' && override.kind !== 'replace')) {
          return loaded
        }
        const source = loaded?.contents ?? readFileSync(file, 'utf8')
        let contents = registry.seesDevicePlatform(file) && override?.kind !== 'replace' ? devicePlatformSource(source, file) : source
        contents = (await worklets?.transform(contents, loaded?.pluginData?.overrideFile ?? file)) ?? contents
        return contents === source ? loaded : { ...loaded, contents, loader: loaded?.loader ?? loaderFor(file), resolveDir: path.dirname(file) }
      })
    },
  }
}

function loadOverride(file: string, override: FileOverride) {
  switch (override.kind) {
    case 'replace':
      return {
        contents: readFileSync(override.file, 'utf8'),
        loader: loaderFor(override.file),
        // Compiled as if it sat where the file it replaces sits.
        resolveDir: path.dirname(file),
        watchFiles: [override.file],
        pluginData: { overrideFile: override.file },
      }
    case 'stub':
      // CommonJS, so importers may take any name from it.
      return { contents: `${STUB_FACTORY}\nmodule.exports = createStub(${JSON.stringify(override.info.name)});`, loader: 'js' as const }
    case 'patch':
      return {
        contents: applyPatches(readFileSync(file, 'utf8'), override),
        loader: loaderFor(file),
        resolveDir: path.dirname(file),
      }
  }
}

/**
 * The same overrides for files Vite serves without pre-bundling: excluded or linked dependencies.
 */
export function overridesPlugin(registry: OverrideRegistry): Plugin {
  return {
    name: 'web-sim:overrides',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === 'web-sim/runtime') {
        return RUNTIME_ENTRY
      }
      if (source === ORIGINAL && importer !== undefined) {
        return ORIGINAL_PREFIX + importer.split('?')[0]
      }
      if (/^\.\.?\//.test(source) && importer !== undefined) {
        const override = registry.overrideForFile(importer.split('?')[0])
        if (override?.kind === 'replace') {
          return resolveBeside(override.file, source)
        }
      }
      return null
    },
    async load(id) {
      if (id.startsWith(ORIGINAL_PREFIX)) {
        const file = id.slice(ORIGINAL_PREFIX.length)
        return compile(readFileSync(file, 'utf8'), file)
      }
      const file = id.split('?')[0]
      const override = registry.overrideForFile(file)
      if (override === null) {
        if (!registry.seesDevicePlatform(file) || !/\.[cm]?[jt]sx?$/.test(file)) {
          return null
        }
        const source = readFileSync(file, 'utf8')
        const contents = devicePlatformSource(source, file)
        return contents === source ? null : contents
      }
      switch (override.kind) {
        case 'replace':
          this.addWatchFile(override.file)
          return compile(readFileSync(override.file, 'utf8'), override.file)
        case 'stub':
          return `${STUB_FACTORY}\nexport default createStub(${JSON.stringify(override.info.name)});`
        case 'patch': {
          const source = applyPatches(readFileSync(file, 'utf8'), override)
          return registry.seesDevicePlatform(file) ? devicePlatformSource(source, file) : source
        }
      }
    },
  }
}

const SOURCE_EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js']

/** `source` relative to the replacement file `file`, when a file is there. */
function resolveBeside(file: string, source: string): string | null {
  const base = path.resolve(path.dirname(file), source)
  for (const extension of SOURCE_EXTENSIONS) {
    const candidate = base + extension
    if (existsSync(candidate) && statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}

async function compile(source: string, file: string): Promise<string> {
  const result = await transform(source, { loader: loaderFor(file), jsx: 'automatic', format: 'esm', sourcefile: file })
  return result.code
}

function loaderFor(file: string): Loader {
  const extension = path.extname(file)
  return extension === '.ts' ? 'ts' : extension === '.tsx' ? 'tsx' : extension === '.css' ? 'css' : 'jsx'
}

/**
 * A stub where any property read, call or construction returns another stub, so `Module.configure().then` chains
 * succeed and do nothing. `then` is undefined, so a stub is never mistaken for a promise.
 */
export const STUB_FACTORY = `
function createStub(name) {
  const target = function () {};
  return new Proxy(target, {
    get(_, property) {
      if (property === 'then' || typeof property === 'symbol') return undefined;
      if (property === '__esModule') return false;
      if (property === 'toString') return () => '[web-sim stub ' + name + ']';
      return createStub(name + '.' + property);
    },
    apply() { return createStub(name + '()'); },
    construct() { return createStub('new ' + name); },
  });
}`
