import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import type { AppInfo } from '../runtime/index.ts'
import type { LoadedPlugin } from './plugins.ts'
import { CLIENT_ENTRY } from './paths.ts'
import type { Project } from './config.ts'
import type { PlatformScope } from './platform.ts'
import { readAppInfo } from './appInfo.ts'

const ASSET_EXTENSIONS = [
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg', 'ttf', 'otf', 'woff', 'woff2',
  'mp4', 'mov', 'webm', 'mp3', 'wav', 'm4a', 'aac', 'lottie', 'riv',
]

const ASSET_REQUIRE = new RegExp(`\\brequire\\(\\s*(['"])([^'"]+\\.(?:${ASSET_EXTENSIONS.join('|')}))\\1\\s*\\)`, 'g')

/**
 * Metro lets app code `require('./image.png')`, which gives an asset an image or font component accepts. Vite only
 * has imports, so each asset require becomes an import of the asset's URL.
 */
export function assetRequires(scope: PlatformScope): Plugin {
  return {
    name: 'web-sim:asset-requires',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0]
      if (!scope.isAppSource(file) || !/\.[cm]?[jt]sx?$/.test(file) || !code.includes('require(')) {
        return null
      }
      const imports: string[] = []
      const seen = new Map<string, string>()
      const replaced = code.replace(ASSET_REQUIRE, (_, _quote: string, specifier: string) => {
        let name = seen.get(specifier)
        if (name === undefined) {
          name = `__webSimAsset${seen.size}`
          seen.set(specifier, name)
          imports.push(`import ${name} from ${JSON.stringify(specifier)};`)
        }
        return name
      })
      return imports.length === 0 ? null : { code: `${imports.join('\n')}\n${replaced}`, map: null }
    },
  }
}

const HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='8' y='2' width='16' height='28' rx='4' fill='%23222'/%3E%3Crect x='10' y='5' width='12' height='22' rx='2' fill='%2368a0ff'/%3E%3C/svg%3E" />
    <title>web-sim</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/@fs${CLIENT_ENTRY}"></script>
  </body>
</html>
`

const APP_CONFIG = 'virtual:web-sim/app-config'
const SIM_CONFIG = 'virtual:web-sim/sim-config'

/**
 * Serves the page, and the module that tells it how to start the app. The shell and the app load the same page;
 * `src/client/entry.ts` picks which one by whether it is framed. Any path under the base serves it, because
 * expo-router keeps the screen in the app frame's URL.
 *
 * A static build has the page as its `index.html`, and copies in the files the app's config names (its icon, splash
 * image and bundled fonts) at the paths the dev server serves them from.
 */
export function appPage(project: Project, deviceIds: { devices: unknown[]; defaultDevice: string; plugins: LoadedPlugin[] }): Plugin {
  let base = '/'
  let building = false
  const staticPage = path.join(project.root, 'index.html')
  const page = HTML.replace('<title>web-sim</title>', `<title>${project.name} · web-sim</title>`)
  return {
    name: 'web-sim:page',
    configResolved(config) {
      base = config.base
      building = config.command === 'build'
    },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '/'
        if (!url.startsWith(base)) {
          // Vite sends the root to the base, and answers anything else outside it with a 404 that names the base.
          next()
          return
        }
        const pathname = `/${url.slice(base.length).split('?')[0]}`
        if (
          req.method !== 'GET' ||
          !(req.headers.accept ?? '').includes('text/html') ||
          pathname.startsWith('/@') ||
          pathname.startsWith('/__') ||
          /\.[a-z0-9]+$/i.test(pathname)
        ) {
          next()
          return
        }
        const html = await server.transformIndexHtml(url, page)
        res.setHeader('Content-Type', 'text/html')
        res.end(html)
      })
    },
    resolveId(source) {
      if (building && source === staticPage) {
        return staticPage
      }
      return source === APP_CONFIG || source === SIM_CONFIG ? `\0${source}` : null
    },
    load(id) {
      if (building && id === staticPage) {
        return page
      }
      if (id === `\0${SIM_CONFIG}`) {
        const appInfo = readAppInfo(project.root, project.name, base)
        if (building) {
          for (const url of servedFiles(appInfo)) {
            const file = servedFile(project.root, base, url)
            if (existsSync(file)) {
              this.emitFile({ type: 'asset', fileName: decodeURI(url.slice(base.length)), source: readFileSync(file) })
            }
          }
        }
        const shells = deviceIds.plugins.filter((plugin) => plugin.active && plugin.shellFile !== null)
        return [
          ...shells.map((plugin, index) => `import plugin${index} from ${JSON.stringify(`/@fs${plugin.shellFile}`)};`),
          `export const plugins = [${shells.map((_, index) => `plugin${index}`).join(', ')}];`,
          `export const projectName = ${JSON.stringify(project.name)};`,
          `export const devices = ${JSON.stringify(deviceIds.devices)};`,
          `export const defaultDevice = ${JSON.stringify(deviceIds.defaultDevice)};`,
          `export const appInfo = ${JSON.stringify(appInfo)};`,
        ].join('\n')
      }
      if (id !== `\0${APP_CONFIG}`) {
        return null
      }
      // Plugins' app modules run first: imports evaluate before the app starts.
      const lines: string[] = deviceIds.plugins
        .filter((plugin) => plugin.active && plugin.appFile !== null)
        .map((plugin) => `import ${JSON.stringify(`/@fs${plugin.appFile}`)};`)
      if (project.routesDir !== null) {
        const dir = project.routesDir
        lines.push(
          `export const mode = 'router';`,
          `export const routesDir = ${JSON.stringify(`${dir}/`)};`,
          `export const routes = import.meta.glob(${JSON.stringify([
            `${dir}/**/*.{ts,tsx,js,jsx}`,
            '!**/*.test.*',
            '!**/*.d.ts',
            '!**/+api.*',
            '!**/+html.*',
            '!**/+native-intent.*',
            '!**/+middleware.*',
          ])}, { eager: true });`,
          `export const loadEntry = null;`,
          `export const loadRouter = () => import('expo-router');`,
        )
      } else {
        lines.push(
          `export const mode = 'entry';`,
          `export const routesDir = null;`,
          `export const routes = null;`,
          `export const loadEntry = () => import(${JSON.stringify(project.entry)});`,
          `export const loadRouter = null;`,
        )
      }
      return lines.join('\n')
    },
  }
}

/** The URLs of the project's files that the app's config names: its icon, splash image and bundled fonts. */
function servedFiles(appInfo: AppInfo): string[] {
  const fonts = [...(appInfo.fonts?.ios ?? []), ...(appInfo.fonts?.android ?? [])].map((face) => face.url)
  return [...new Set([appInfo.icon, appInfo.splash?.image, ...fonts].filter((url): url is string => url !== undefined))]
}

/** The file the dev server serves at `url`: under the project's root, or anywhere through `@fs/`. */
function servedFile(root: string, base: string, url: string): string {
  const served = decodeURI(url.slice(base.length))
  return served.startsWith('@fs/') ? served.slice('@fs'.length) : path.join(root, served)
}
