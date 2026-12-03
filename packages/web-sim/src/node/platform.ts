import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Plugin as EsbuildPlugin } from 'esbuild'
import type { Plugin, ViteDevServer } from 'vite'
import type { Platform } from '../devices/types.ts'
import { STUB_FACTORY } from './overrides/plugin.ts'
import { RN_APP_SHIM, RN_DEEP_SHIM, RN_LIBRARY_SHIM } from './paths.ts'

const SCRIPT_EXTENSIONS = ['.tsx', '.ts', '.jsx', '.js', '.mjs']

/**
 * Deep imports into React Native's own source that libraries make, and what in `deep.ts` stands in for each one's
 * default export. Any other deep import gets a stub.
 */
const DEEP_IMPORTS: Record<string, string> = {
  'Libraries/Utilities/codegenNativeComponent': 'codegenNativeComponent',
  'Libraries/Utilities/codegenNativeCommands': 'codegenNativeCommands',
  'Libraries/TurboModule/TurboModuleRegistry': 'TurboModuleRegistry',
  'Libraries/Image/resolveAssetSource': 'resolveAssetSource',
  'Libraries/Utilities/Platform': 'Platform',
  'Libraries/vendor/emitter/EventEmitter': 'EventEmitter',
}

/**
 * The platform split. App code is resolved and run as if on the simulated device: `.ios.tsx` (or `.android.tsx`),
 * then `.native.tsx`, then `.tsx`, falling back to `.web.tsx` only when nothing else exists, and `Platform.OS` and
 * `process.env.EXPO_OS` report the device's platform. Dependencies keep their web builds and see `web`, because
 * their native branches call native modules that do not exist here, unless an override's `platform: 'device'` (or
 * the config's `devicePlatform`) says a package's branches are look and feel: then its `react-native` is the app's,
 * and its `process.env.EXPO_OS` the device's platform, while its files still resolve as web.
 *
 * One dev server serves one platform at a time. Switching it drops every transformed app module, so the app reloads
 * with the other platform's files.
 */
export class PlatformScope {
  platform: Platform
  private server: ViteDevServer | null = null

  readonly projectRoot: string
  readonly resolveNativeFiles: boolean
  /** Whether a dependency's file sees the device's platform (`platform: 'device'` overrides, `devicePlatform`). */
  readonly libraryOnDevice: (file: string) => boolean

  constructor(projectRoot: string, initial: Platform, resolveNativeFiles: boolean, libraryOnDevice: (file: string) => boolean = () => false) {
    this.projectRoot = projectRoot
    this.resolveNativeFiles = resolveNativeFiles
    this.platform = initial
    this.libraryOnDevice = libraryOnDevice
  }

  /** What `react-native` resolves to for an import from `importer`. */
  reactNativeFor(importer: string | undefined): string {
    if (importer === undefined) {
      return RN_LIBRARY_SHIM
    }
    const file = importer.split('?')[0]
    return this.isAppSource(file) || this.libraryOnDevice(file) ? RN_APP_SHIM : RN_LIBRARY_SHIM
  }

  isAppSource(file: string): boolean {
    return (
      file.startsWith(this.projectRoot + path.sep) &&
      !file.includes(`${path.sep}node_modules${path.sep}`) &&
      !file.startsWith('\0')
    )
  }

  setPlatform(platform: Platform): boolean {
    if (platform === this.platform) {
      return false
    }
    this.platform = platform
    this.server?.environments.client.moduleGraph.invalidateAll()
    return true
  }

  /** The file an app import should load on this platform, given the one Vite's web resolution found. */
  variantOf(file: string): string {
    const extension = path.extname(file)
    if (!SCRIPT_EXTENSIONS.includes(extension)) {
      return file
    }
    const stem = file.slice(0, -extension.length).replace(/\.(web|ios|android|native)$/, '')
    for (const suffix of [`.${this.platform}`, '.native', '']) {
      for (const candidate of SCRIPT_EXTENSIONS) {
        if (existsSync(stem + suffix + candidate)) {
          return stem + suffix + candidate
        }
      }
    }
    return file
  }

  vitePlugin(): Plugin {
    const scope = this
    return {
      name: 'web-sim:platform',
      enforce: 'pre',
      configureServer: (server) => {
        this.server = server
      },
      async resolveId(source, importer, options) {
        if (source === 'react-native') {
          return scope.reactNativeFor(importer)
        }
        if (source.startsWith('react-native/') && !source.endsWith('.json')) {
          return deepImportId(source)
        }
        if (
          !scope.resolveNativeFiles ||
          importer === undefined ||
          !scope.isAppSource(importer.split('?')[0]) ||
          SCRIPT_EXTENSIONS.includes(path.extname(source)) ||
          source.includes('?')
        ) {
          return null
        }
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true })
        if (resolved == null || !scope.isAppSource(resolved.id)) {
          return resolved
        }
        const variant = scope.variantOf(resolved.id)
        return variant === resolved.id ? resolved : variant
      },
      load(id) {
        return id.startsWith(DEEP_PREFIX) ? deepImportModule(id.slice(DEEP_PREFIX.length), 'esm') : null
      },
      transform: (code, id) => {
        const file = id.split('?')[0]
        if (!this.isAppSource(file) || !code.includes('process.env.EXPO_OS')) {
          return null
        }
        return { code: code.replaceAll('process.env.EXPO_OS', JSON.stringify(this.platform)), map: null }
      },
    }
  }

  esbuildPlugin(): EsbuildPlugin {
    const scope = this
    return {
      name: 'web-sim-platform',
      setup(build) {
        build.onResolve({ filter: /^react-native$/ }, ({ importer }) => ({ path: scope.reactNativeFor(importer || undefined) }))
        build.onResolve({ filter: /^react-native\/.+/ }, ({ path: source }) =>
          source.endsWith('.json') ? undefined : { path: source, namespace: 'web-sim-rn-deep' },
        )
        build.onLoad({ filter: /.*/, namespace: 'web-sim-rn-deep' }, ({ path: source }) => ({
          contents: deepImportModule(source, 'cjs-compatible'),
          loader: 'js',
          resolveDir: path.dirname(RN_DEEP_SHIM),
        }))
      },
    }
  }
}

const DEEP_PREFIX = '\0web-sim-rn-deep:'

function deepImportId(source: string): string {
  return DEEP_PREFIX + source
}

function deepImportModule(source: string, mode: 'esm' | 'cjs-compatible'): string {
  const subpath = source.slice('react-native/'.length).replace(/\.js$/, '')
  const name = DEEP_IMPORTS[subpath]
  if (name !== undefined) {
    return `export * from ${JSON.stringify(RN_DEEP_SHIM)};\nexport { ${name} as default } from ${JSON.stringify(RN_DEEP_SHIM)};`
  }
  return mode === 'esm'
    ? `${STUB_FACTORY}\nexport default createStub(${JSON.stringify(source)});`
    : `${STUB_FACTORY}\nmodule.exports = createStub(${JSON.stringify(source)});`
}
