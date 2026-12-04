import { existsSync, watch } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import path from 'node:path'
import react from '@vitejs/plugin-react'
import { createServer, type InlineConfig, mergeConfig, type Plugin, searchForWorkspaceRoot, type ViteDevServer } from 'vite'
import { DEFAULT_DEVICE_ID, DEVICES } from '../devices/catalog.ts'
import type { Platform } from '../devices/types.ts'
import { appPage, assetRequires } from './appSource.ts'
import { loadProject, type Project } from './config.ts'
import { defineOverrides } from './overrides/define.ts'
import { overridesEsbuild, overridesPlugin } from './overrides/plugin.ts'
import { OverrideRegistry } from './overrides/registry.ts'
import { BUILT_IN_OVERRIDES, BUILT_IN_PLUGINS, CLIENT_ENTRY, PACKAGE_ROOT, SHELL_API_ENTRY } from './paths.ts'
import { controlChannel } from './control.ts'
import { appProxy } from './proxy.ts'
import { EventStore, eventsChannel } from './events/store.ts'
import { type LoadedPlugin, loadPlugins } from './plugins.ts'
import { PlatformScope } from './platform.ts'
import { loadWorklets, type Worklets, workletsPlugin } from './worklets.ts'

export const DEFAULT_PORT = 5310

/** Libraries resolve their web builds: `.web.tsx` before `.tsx`. */
const WEB_EXTENSIONS = ['.web.tsx', '.web.ts', '.web.mjs', '.web.js', '.web.jsx', '.tsx', '.ts', '.mjs', '.js', '.jsx', '.json']

export type SimContext = {
  project: Project
  registry: OverrideRegistry
  scope: PlatformScope
  plugins: LoadedPlugin[]
}

export async function loadContext(projectRoot: string): Promise<SimContext> {
  const project = await loadProject(projectRoot)
  const { config } = project
  const plugins = await loadPlugins({
    projectRoot,
    builtInDir: BUILT_IN_PLUGINS,
    configured: config.plugins ?? [],
    configFile: project.configFile,
    disabled: config.disablePlugins ?? [],
  })
  const registry = await OverrideRegistry.load(
    [
      { dir: path.resolve(projectRoot, config.overridesDir ?? 'web-sim/overrides'), origin: 'project' },
      ...plugins.flatMap((plugin) => (plugin.overridesDir !== null ? [{ dir: plugin.overridesDir, origin: plugin.origin === 'config' ? ('project' as const) : ('built-in' as const) }] : [])),
      { dir: BUILT_IN_OVERRIDES, origin: 'built-in' },
    ],
    [
      ...(config.overrides ?? []),
      ...(config.stub ?? []).map((name) => defineOverrides(name, [{ versions: '*', stub: true, note: 'stub in web-sim.config' }])),
    ],
  )
  registry.devicePlatformPackages = new Set(config.devicePlatform ?? [])
  for (const plugin of plugins) {
    if (plugin.dir !== null) {
      registry.addHashedDir(plugin.dir)
    }
  }
  const devices = [...DEVICES, ...(config.devices ?? [])]
  const defaultDevice = devices.find((device) => device.id === (config.defaultDevice ?? DEFAULT_DEVICE_ID)) ?? devices[0]
  const scope = new PlatformScope(projectRoot, defaultDevice.platform, config.resolveNativeFiles ?? true, (file) => registry.seesDevicePlatform(file))
  return { project, registry, scope, plugins }
}

/** Where a dev server keeps its event log: one directory per port, as Vite keeps one pre-bundle per port. */
export function eventsDir(projectRoot: string, port: number): string {
  return path.join(projectRoot, 'node_modules', '.cache', 'web-sim', String(port))
}

/**
 * Where the dev server listens, the host names it answers to, and the path it serves under (`port`, `host`,
 * `allowedHosts`, `base` in the config).
 */
export type ServerOptions = {
  port: number
  host?: string | boolean
  allowedHosts?: string[] | true
  base?: string
}

export async function createSimServer(context: SimContext, options: ServerOptions, events = new EventStore(eventsDir(context.project.root, options.port))): Promise<ViteDevServer> {
  const { project, registry, scope, plugins } = context
  const { config } = project
  const { port } = options
  const base = normalizeBase(options.base)
  const devices = [...DEVICES, ...(config.devices ?? [])]
  const defaultDevice = config.defaultDevice ?? DEFAULT_DEVICE_ID

  registry.onWarning = (warning) => console.warn(`\x1b[33mweb-sim\x1b[0m ${warning.message}`)

  const worklets = loadWorklets(project.root)
  const babelPlugins = babelPluginsFor(context, worklets)

  const vite: InlineConfig = {
    configFile: false,
    root: project.root,
    // One pre-bundle per port, so two simulators can serve one app at once.
    cacheDir: path.join(project.root, 'node_modules', '.vite', `web-sim-${port}`),
    base,
    appType: 'custom',
    clearScreen: false,
    plugins: [
      endpointsUnderBase(),
      appPage(project, { devices, defaultDevice, plugins }),
      controlChannel(events),
      ...(config.proxy === false ? [] : [appProxy(path.join(project.root, 'node_modules', '.cache', 'web-sim', 'cookies.json'))]),
      eventsChannel(events),
      ...plugins.flatMap((plugin) => plugin.vite ?? []),
      scope.vitePlugin(),
      overridesPlugin(registry),
      workletsPlugin(worklets),
      assetRequires(scope),
      platformChannel(scope),
      metroSockets(),
      react({
        babel: (id) => ({ plugins: babelPlugins(id.split('?')[0]) }) as never,
      }),
    ],
    define: {
      ...sourceDefines(project, base),
      __WEB_SIM_PROXY__: JSON.stringify(config.proxy !== false),
      __WEB_SIM_STATIC__: 'false',
    },
    resolve: appResolve(project),
    optimizeDeps: {
      entries: [
        CLIENT_ENTRY,
        ...(project.routesDir !== null ? [`${project.routesDir.slice(1)}/**/*.{ts,tsx,js,jsx}`] : []),
        ...(project.entry !== null ? [project.entry.slice(1)] : []),
      ],
      include: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-native-web'],
      // web-sim's own source, served as it is. Installed (in node_modules), Vite would otherwise pre-bundle it once a
      // panel imports it, and reload the page the first time.
      exclude: ['web-sim/shell'],
      esbuildOptions: {
        plugins: [scope.esbuildPlugin(), overridesEsbuild(registry, worklets)],
        loader: { '.js': 'jsx' },
        resolveExtensions: WEB_EXTENSIONS,
        define: sourceDefines(project, base),
      },
    },
    server: {
      port,
      host: options.host,
      // Vite adds `host` to the list it's given, so each server gets a copy.
      allowedHosts: Array.isArray(options.allowedHosts) ? [...options.allowedHosts] : options.allowedHosts,
      strictPort: true,
      fs: { allow: [searchForWorkspaceRoot(project.root), PACKAGE_ROOT] },
      // DevTools skips web-sim's own frames, so a console.log the app makes points at the app, not at the wrapper that
      // logs it. A linked install of web-sim resolves outside node_modules, which Vite's default misses.
      sourcemapIgnoreList: (sourcePath, sourcemapPath) =>
        sourcePath.includes('node_modules') || path.resolve(path.dirname(sourcemapPath), sourcePath).startsWith(PACKAGE_ROOT),
    },
  }
  const server = await createServer(config.vite ? mergeConfig(vite, config.vite) : vite)
  await server.listen()
  return server
}

/**
 * The app's and the libraries' `process.env` and React Native's globals. A static build is a development build too:
 * React's warnings stay, and react-native-web names its style classes as web-sim's layout rules expect.
 */
export function sourceDefines(project: Project, base: string): Record<string, string> {
  return {
    __DEV__: 'true',
    global: 'globalThis',
    'process.env.NODE_ENV': JSON.stringify('development'),
    'process.env.EXPO_OS': JSON.stringify('web'),
    'process.env.EXPO_BASE_URL': JSON.stringify(expoBaseUrl(base)),
    'process.env': JSON.stringify({ NODE_ENV: 'development', EXPO_OS: 'web', EXPO_BASE_URL: expoBaseUrl(base), ...project.env }),
  }
}

/** How the app's and the libraries' imports resolve, in the dev server and in a static build. */
export function appResolve(project: Project) {
  return {
    // Hooks only work against the React that is rendering, so every import reaches the app's copy.
    dedupe: ['react', 'react-dom', 'react-native-web'],
    extensions: WEB_EXTENSIONS,
    alias: [{ find: /^web-sim\/shell$/, replacement: SHELL_API_ENTRY }, ...project.aliases],
  }
}

/**
 * The app's own Babel plugins compile its files; the Worklets plugin compiles every file, as Metro's does: linked
 * workspace packages outside the app here, dependencies in `overridesEsbuild` and `workletsPlugin`.
 */
export function babelPluginsFor({ project, scope }: SimContext, worklets: Worklets | null): (file: string) => unknown[] {
  return (file) => [
    ...(scope.isAppSource(file) ? (project.config.babelPlugins ?? []) : []),
    ...(worklets !== null && !file.startsWith(PACKAGE_ROOT + path.sep) && !file.startsWith('\0') ? [worklets.plugin] : []),
  ]
}

/** `base` with a leading and a trailing slash, as Vite gives it to the browser: `p/abc` is `/p/abc/`. */
export function normalizeBase(base: string | undefined): string {
  const trimmed = (base ?? '').replace(/^\/+|\/+$/g, '')
  return trimmed === '' ? '/' : `/${trimmed}/`
}

/**
 * expo-router's base URL, which it takes off the path before matching a route and puts back on the path it navigates
 * to: `/p/abc`, or nothing at the root.
 */
function expoBaseUrl(base: string): string {
  return base.slice(0, -1)
}

/**
 * Behind a reverse proxy that forwards only what's under the base, the shell and the app reach the simulator's
 * endpoints (`/__web-sim/control`, `/events`, `/proxy`, the sockets) under it too. They are answered there as at the
 * root, where the CLI reaches them: the base comes off before web-sim's handlers see the request, since they run ahead
 * of Vite's own base handling.
 */
function endpointsUnderBase(): Plugin {
  return {
    name: 'web-sim:endpoints-under-base',
    configureServer(server) {
      const prefix = `${server.config.base}__web-sim/`
      if (server.config.base === '/') {
        return
      }
      const strip = (req: IncomingMessage) => {
        if (req.url?.startsWith(prefix)) {
          req.url = req.url.slice(server.config.base.length - 1)
        }
      }
      server.middlewares.use((req, _res, next) => {
        strip(req)
        next()
      })
      server.httpServer?.prependListener('upgrade', strip)
    },
  }
}

/**
 * Expo's dev-mode client opens Metro's sockets (`/hot` for fast refresh, `/message` for dev tools), which this server
 * doesn't have. Left unanswered, each stays connecting for good, and Chrome opens one WebSocket to a host at a time,
 * so every later socket to the dev server (the app's proxied ones too) would wait behind them. They are turned away
 * at once.
 */
function metroSockets(): Plugin {
  return {
    name: 'web-sim:metro-sockets',
    configureServer(server) {
      server.httpServer?.on('upgrade', (req, socket) => {
        const path = (req.url ?? '').split('?')[0]
        if (path === '/hot' || path === '/message' || path === '/debugger-proxy' || path.startsWith('/inspector')) {
          socket.end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
        }
      })
    },
  }
}

/**
 * The shell tells the server which platform the device it shows runs, before it loads the app, so app files resolve
 * for that platform.
 */
function platformChannel(scope: PlatformScope): Plugin {
  return {
    name: 'web-sim:platform-channel',
    configureServer(server) {
      server.ws.on('web-sim:platform', (data: { platform: Platform }, client) => {
        const changed = scope.setPlatform(data.platform)
        if (changed) {
          server.config.logger.info(`\x1b[36mweb-sim\x1b[0m app code now resolves for ${data.platform}`, { timestamp: true })
        }
        client.send('web-sim:platform-ready', { platform: scope.platform })
      })
    },
  }
}

/**
 * Runs the dev server, and starts it again when an override or the config changes: overrides decide what the
 * pre-bundle holds, so they are read once per server.
 */
export async function runDevServer(projectRoot: string, options: Partial<ServerOptions>): Promise<void> {
  let context = await loadContext(projectRoot)
  // The command line's options win over the config's. The config can change while the server runs; they can't.
  const optionsFor = ({ config }: Project): ServerOptions => ({
    port: options.port ?? config.port ?? DEFAULT_PORT,
    host: options.host ?? config.host,
    allowedHosts: options.allowedHosts ?? config.allowedHosts,
    base: options.base ?? config.base,
  })
  const { port } = optionsFor(context.project)
  // One log for the life of the process, across the restarts below.
  const events = new EventStore(eventsDir(projectRoot, port))
  let server = await createSimServer(context, optionsFor(context.project), events)
  printBanner(context, server, optionsFor(context.project))

  const watched = [
    path.resolve(projectRoot, context.project.config.overridesDir ?? 'web-sim/overrides'),
    BUILT_IN_OVERRIDES,
    BUILT_IN_PLUGINS,
    ...(context.project.configFile !== null ? [context.project.configFile] : []),
  ].filter((target) => existsSync(target))

  let timer: NodeJS.Timeout | undefined
  let restarting = Promise.resolve()
  const restart = (reason: string) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      restarting = restarting.then(async () => {
        console.log(`\x1b[36mweb-sim\x1b[0m ${reason} changed, restarting`)
        const platform = context.scope.platform
        await server.close()
        try {
          context = await loadContext(projectRoot)
          context.scope.platform = platform
          server = await createSimServer(context, { ...optionsFor(context.project), port }, events)
        } catch (error) {
          console.error(error)
        }
      })
    }, 150)
  }
  for (const target of watched) {
    watch(target, { recursive: true }, (_, file) => restart(path.relative(projectRoot, path.join(target, file ?? ''))))
  }
}

function printBanner(context: SimContext, server: ViteDevServer, { allowedHosts = [] }: ServerOptions) {
  const { project, registry } = context
  const mode = project.routesDir !== null ? `expo-router app in ${project.routesDir.slice(1)}` : `entry ${project.entry?.slice(1)}`
  const urls = [...(server.resolvedUrls?.local ?? []), ...(server.resolvedUrls?.network ?? [])]
  console.log(`
  \x1b[1mweb-sim\x1b[0m  ${project.name} (${mode})
  ${urls.map((url) => `\x1b[36m${url}\x1b[0m`).join('\n  ')}${allowedHosts === true ? '\n  answers any host name' : allowedHosts.length > 0 ? `\n  also answers ${allowedHosts.join(', ')}` : ''}
  ${registry.packages().length} packages with overrides
  plugins: ${context.plugins.filter((plugin) => plugin.active).map((plugin) => plugin.name).join(', ') || 'none'}
`)
}
