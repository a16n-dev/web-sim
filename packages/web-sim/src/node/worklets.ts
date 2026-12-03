import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { transformAsync } from '@babel/core'
import type { Plugin } from 'vite'

/**
 * The Worklets Babel plugin (Reanimated 4), run where Metro runs it: over every file, the app's dependencies too.
 * Without it, a library that calls `useAnimatedStyle(() => ...)` with no dependency array throws on the web, since
 * Reanimated has nothing to tell it when the style's inputs change.
 */
export type Worklets = {
  /** The plugin, for the app's own files, which `@vitejs/plugin-react` compiles with Babel already. */
  plugin: string
  /** Changes with the plugin's version, so pre-bundles made by another one are rebuilt. */
  key: string
  /** A dependency's file with its worklets compiled, or null when it has none. */
  transform(code: string, file: string): Promise<string | null>
}

export function loadWorklets(projectRoot: string): Worklets | null {
  const requireFromProject = createRequire(path.join(projectRoot, 'package.json'))
  let plugin: string
  try {
    plugin = requireFromProject.resolve('react-native-worklets/plugin')
  } catch {
    // Not a Reanimated 4 app.
    return null
  }
  const version = readVersion(path.join(path.dirname(plugin), '..', 'package.json'))
  return {
    plugin,
    key: `worklets-${version}`,
    async transform(code, file) {
      if (!mayHaveWorklets(code)) {
        return null
      }
      const typescript = /\.[cm]?tsx?$/.test(file)
      const result = await transformAsync(code, {
        filename: file,
        babelrc: false,
        configFile: false,
        compact: false,
        retainLines: true,
        sourceType: 'unambiguous',
        parserOpts: { plugins: typescript ? ['jsx', 'typescript'] : ['jsx'] },
        plugins: [plugin],
      })
      return result?.code ?? null
    },
  }
}

/**
 * Whether a file may hold a worklet: a `'worklet'` directive, or a call to Reanimated or Worklets, whose callbacks the
 * plugin makes worklets of. Most files have neither, and skip Babel.
 */
export function mayHaveWorklets(code: string): boolean {
  return /\breact-native-(?:reanimated|worklets)\b|["']worklet["']/.test(code)
}

/**
 * Worklets in the dependencies Vite serves without pre-bundling: linked or excluded ones. `@vitejs/plugin-react`
 * leaves `node_modules` alone, so this plugin compiles them.
 */
export function workletsPlugin(worklets: Worklets | null): Plugin {
  return {
    name: 'web-sim:worklets',
    async transform(code, id) {
      const file = id.split('?')[0]
      if (worklets === null || file.startsWith('\0') || !file.includes(`${path.sep}node_modules${path.sep}`) || !/\.[cm]?[jt]sx?$/.test(file)) {
        return null
      }
      const compiled = await worklets.transform(code, file)
      return compiled === null ? null : { code: compiled, map: null }
    },
  }
}

function readVersion(packageJson: string): string {
  try {
    return String(JSON.parse(readFileSync(packageJson, 'utf8')).version)
  } catch {
    return 'unknown'
  }
}
