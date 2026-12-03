/**
 * Checks that worklets in dependencies are compiled as Metro compiles them: a library calling
 * `useAnimatedStyle(() => ...)` with no dependency array, pre-bundled and served unbundled, comes out with the
 * Worklets plugin's closure. Without it, Reanimated throws on the web.
 *
 *   pnpm check:worklets
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { overridesEsbuild } from '../src/node/overrides/plugin.ts'
import { OverrideRegistry } from '../src/node/overrides/registry.ts'
import { loadWorklets, mayHaveWorklets, workletsPlugin } from '../src/node/worklets.ts'

const example = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../examples/expo-default')
const worklets = loadWorklets(example)
if (worklets === null) {
  throw new Error(`react-native-worklets/plugin doesn't resolve from ${example}: run pnpm install`)
}

const LIBRARY = `import { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
export function useFade() {
  const opacity = useSharedValue(0);
  return useAnimatedStyle(() => ({ opacity: opacity.value }));
}
`
const PLAIN = `export const add = (a, b) => a + b;\n`

const root = mkdtempSync(path.join(tmpdir(), 'web-sim-worklets-'))
const failures: string[] = []
try {
  const dir = path.join(root, 'node_modules', 'fade-library')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'index.js'), LIBRARY)
  writeFileSync(path.join(dir, 'plain.js'), PLAIN)

  // Pre-bundled, as Vite pre-bundles nearly every dependency.
  const registry = await OverrideRegistry.load([])
  const bundled = await build({
    entryPoints: [path.join(dir, 'index.js')],
    bundle: true,
    write: false,
    format: 'esm',
    external: ['react-native-reanimated'],
    plugins: [overridesEsbuild(registry, worklets)],
  })
  const bundle = bundled.outputFiles[0].text
  if (!bundle.includes('__closure')) {
    failures.push(`pre-bundled library has no worklet closure:\n${bundle}`)
  }

  // Served unbundled, as a linked or excluded dependency is.
  const transform = workletsPlugin(worklets).transform as (code: string, id: string) => Promise<{ code: string } | null>
  const served = await transform(LIBRARY, path.join(dir, 'index.js'))
  if (served === null || !served.code.includes('__closure')) {
    failures.push(`served library has no worklet closure:\n${served?.code}`)
  }
  if ((await transform(PLAIN, path.join(dir, 'plain.js'))) !== null || mayHaveWorklets(PLAIN)) {
    failures.push('a file with no worklets went through Babel')
  }
} finally {
  rmSync(root, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(failures.join('\n\n'))
  process.exit(1)
}
console.log('worklets: dependencies compiled')
