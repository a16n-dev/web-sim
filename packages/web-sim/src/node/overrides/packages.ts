import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs'
import path from 'node:path'

export type PackageInfo = {
  name: string
  version: string
  /** The package's root directory, real path. */
  dir: string
  json: Record<string, unknown>
}

const byDir = new Map<string, PackageInfo | null>()

function readPackage(dir: string): PackageInfo | null {
  if (byDir.has(dir)) {
    return byDir.get(dir)!
  }
  const file = path.join(dir, 'package.json')
  let info: PackageInfo | null = null
  if (existsSync(file)) {
    try {
      const json = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
      if (typeof json.name === 'string' && typeof json.version === 'string') {
        info = { name: json.name, version: json.version, dir, json }
      }
    } catch {
      info = null
    }
  }
  byDir.set(dir, info)
  return info
}

/**
 * The package a file belongs to: the nearest `package.json` above it with a name and a version. Nested
 * `package.json` files that only set `type` or `sideEffects` are skipped.
 */
export function packageOfFile(file: string): { info: PackageInfo; relative: string } | null {
  let dir = path.dirname(file)
  while (true) {
    const info = readPackage(dir)
    if (info !== null) {
      return { info, relative: path.relative(dir, file).split(path.sep).join('/') }
    }
    const parent = path.dirname(dir)
    if (parent === dir || path.basename(dir) === 'node_modules') {
      return null
    }
    dir = parent
  }
}

/**
 * The installed copy of a package that an import from `fromDir` reaches, found as Node finds it: the nearest
 * `node_modules/<name>` above. With pnpm, each package's own dependencies sit next to it, so two importers can reach
 * two versions.
 */
export function findPackage(name: string, fromDir: string): PackageInfo | null {
  let dir = fromDir
  while (true) {
    const candidate = path.join(dir, 'node_modules', name)
    if (existsSync(path.join(candidate, 'package.json'))) {
      return readPackage(realpathSync(candidate))
    }
    const parent = path.dirname(dir)
    if (parent === dir) {
      return null
    }
    dir = parent
  }
}

/** `@scope/name/sub/path` → `['@scope/name', 'sub/path']`. Null for relative, absolute and virtual specifiers. */
export function splitSpecifier(specifier: string): [string, string] | null {
  if (!/^[@a-zA-Z0-9]/.test(specifier) || specifier.includes(':')) {
    return null
  }
  const parts = specifier.split('/')
  const nameLength = specifier.startsWith('@') ? 2 : 1
  if (parts.length < nameLength) {
    return null
  }
  return [parts.slice(0, nameLength).join('/'), parts.slice(nameLength).join('/')]
}

const ENTRY_EXTENSIONS = ['.web.js', '.web.mjs', '.js', '.mjs', '.cjs', '/index.web.js', '/index.js']

/**
 * The files a bundler might pick as a package's entry point for the web: its `exports` conditions, `browser`,
 * `module` and `main`. A `replace` override applies to all of them, so it holds whichever one an import reaches.
 */
export function entryFiles(info: PackageInfo): string[] {
  const candidates: string[] = []
  const exportsField = info.json.exports
  const rootExport =
    typeof exportsField === 'string'
      ? exportsField
      : exportsField !== null && typeof exportsField === 'object'
        ? ((exportsField as Record<string, unknown>)['.'] ?? null)
        : null
  collectExportTargets(rootExport, candidates)
  for (const field of ['browser', 'module', 'main']) {
    const value = info.json[field]
    if (typeof value === 'string') {
      candidates.push(value)
    }
  }
  if (candidates.length === 0) {
    candidates.push('index')
  }
  const files = new Set<string>()
  for (const candidate of candidates) {
    const base = path.join(info.dir, candidate)
    for (const suffix of ['', ...ENTRY_EXTENSIONS]) {
      const file = base + suffix
      if (existsSync(file) && statSync(file).isFile()) {
        files.add(file)
      }
    }
  }
  return [...files]
}

function collectExportTargets(target: unknown, into: string[]): void {
  if (typeof target === 'string') {
    into.push(target)
  } else if (Array.isArray(target)) {
    target.forEach((item) => collectExportTargets(item, into))
  } else if (target !== null && typeof target === 'object') {
    for (const [condition, value] of Object.entries(target)) {
      if (condition !== 'types' && condition !== 'react-native' && condition !== 'node') {
        collectExportTargets(value, into)
      }
    }
  }
}
