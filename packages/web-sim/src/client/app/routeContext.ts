import type { Platform } from '../../devices/types.ts'

type RouteContext = {
  (key: string): unknown
  keys(): string[]
  resolve(key: string): string
  id: string
}

/**
 * Stands in for the `require.context` Metro gives expo-router. Keys are paths relative to the routes directory,
 * such as `./(tabs)/index.tsx`. Of a route's platform variants, the device's own wins, then `.native`, then the
 * plain file, then `.web`, and the key drops the variant, as Metro's resolution would.
 */
export function routeContext(modules: Record<string, unknown>, routesDir: string, platform: Platform): RouteContext {
  const ranks: Record<string, number> = { [platform]: 0, native: 1, '': 2, web: 3 }
  const chosen = new Map<string, { file: string; rank: number }>()
  for (const file of Object.keys(modules)) {
    const relative = `./${file.slice(routesDir.length)}`
    const match = /^(.*?)(?:\.(ios|android|native|web))?(\.[cm]?[jt]sx?)$/.exec(relative)
    if (match === null) {
      continue
    }
    const [, stem, variant = '', extension] = match
    const rank = ranks[variant]
    if (rank === undefined) {
      continue
    }
    const key = stem + extension
    const current = chosen.get(key)
    if (current === undefined || rank < current.rank) {
      chosen.set(key, { file, rank })
    }
  }
  const routes = new Map([...chosen].map(([key, { file }]) => [key, modules[file]]))
  return Object.assign(
    (key: string) => {
      if (!routes.has(key)) {
        throw new Error(`No route file ${key}`)
      }
      return routes.get(key)
    },
    { keys: () => [...routes.keys()], resolve: (key: string) => key, id: 'web-sim-routes' },
  )
}
