import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { findPackage, type PackageInfo } from './overrides/packages.ts'
import type { SimContext } from './server.ts'

type Status = 'override' | 'stub' | 'unmatched' | 'native-no-web' | 'native-web' | 'js'

export type DoctorRow = { name: string; version: string | null; status: Status; detail: string }

/**
 * Every direct dependency of the app, and how it runs in the simulator: changed by an override, stubbed, a native
 * module with its own web build, or a native module with nothing for the web, which needs an override or a stub.
 */
export function diagnose(context: SimContext): DoctorRow[] {
  const { project, registry } = context
  const packageJson = JSON.parse(readFileSync(path.join(project.root, 'package.json'), 'utf8')) as {
    dependencies?: Record<string, string>
  }
  const rows: DoctorRow[] = []
  for (const name of Object.keys(packageJson.dependencies ?? {}).sort()) {
    const info = findPackage(name, project.root)
    if (info === null) {
      rows.push({ name, version: null, status: 'js', detail: 'not installed' })
      continue
    }
    const rule = registry.ruleFor(info)
    if (rule !== null) {
      const kinds = [
        rule.stub && 'stub',
        rule.replace && 'replaces entry',
        rule.files && `replaces ${Object.keys(rule.files).length} file(s)`,
        rule.patch && `${rule.patch.length} patch(es)`,
      ].filter(Boolean)
      rows.push({
        name,
        version: info.version,
        status: rule.stub ? 'stub' : 'override',
        detail: `${kinds.join(', ')} · ${rule.origin} '${rule.versions}'${rule.note ? ` · ${rule.note}` : ''}`,
      })
      continue
    }
    if (registry.rulesFor(name).length > 0) {
      rows.push({
        name,
        version: info.version,
        status: 'unmatched',
        detail: `overrides exist for ${registry.rulesFor(name).map((r) => `'${r.versions}'`).join(', ')}, none for this version`,
      })
      continue
    }
    const native = nativeKind(info)
    if (native === null) {
      rows.push({ name, version: info.version, status: 'js', detail: '' })
    } else if (hasWebBuild(info)) {
      rows.push({ name, version: info.version, status: 'native-web', detail: `${native}, ships a web build` })
    } else {
      rows.push({ name, version: info.version, status: 'native-no-web', detail: `${native} with no web build: add an override or a stub` })
    }
  }
  return rows
}

function nativeKind(info: PackageInfo): string | null {
  if (existsSync(path.join(info.dir, 'expo-module.config.json'))) {
    return 'Expo module'
  }
  if (info.json.codegenConfig !== undefined) {
    return 'native module'
  }
  if (existsSync(path.join(info.dir, 'ios')) || existsSync(path.join(info.dir, 'android'))) {
    return 'native module'
  }
  return null
}

function hasWebBuild(info: PackageInfo): boolean {
  const expoConfig = path.join(info.dir, 'expo-module.config.json')
  if (existsSync(expoConfig)) {
    const config = JSON.parse(readFileSync(expoConfig, 'utf8')) as { platforms?: string[] }
    if (config.platforms?.includes('web')) {
      return true
    }
  }
  if (typeof info.json.browser === 'string' || typeof info.json.browser === 'object') {
    return true
  }
  return containsWebFile(info.dir, 4)
}

function containsWebFile(dir: string, depth: number): boolean {
  if (depth < 0) {
    return false
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.') || entry.name === 'ios' || entry.name === 'android') {
      continue
    }
    if (entry.isFile() && /\.web\.(js|mjs|ts|tsx)$/.test(entry.name)) {
      return true
    }
    if (entry.isDirectory() && containsWebFile(path.join(dir, entry.name), depth - 1)) {
      return true
    }
  }
  return false
}

const LABELS: Record<Status, string> = {
  override: '\x1b[36moverride\x1b[0m ',
  stub: '\x1b[36mstub\x1b[0m     ',
  unmatched: '\x1b[33mno match\x1b[0m ',
  'native-no-web': '\x1b[31mmissing\x1b[0m  ',
  'native-web': '\x1b[32mweb build\x1b[0m',
  js: '\x1b[2mjs\x1b[0m       ',
}

export function printDiagnosis(rows: DoctorRow[], verbose: boolean): number {
  const width = Math.max(...rows.map((row) => row.name.length + (row.version?.length ?? 0) + 1))
  for (const row of rows) {
    if (!verbose && row.status === 'js') {
      continue
    }
    const id = `${row.name}@${row.version ?? '?'}`
    console.log(`${LABELS[row.status]}  ${id.padEnd(width + 1)}  ${row.detail}`)
  }
  const problems = rows.filter((row) => row.status === 'native-no-web' || row.status === 'unmatched')
  console.log(
    `\n${rows.length} dependencies · ${rows.filter((r) => r.status === 'override' || r.status === 'stub').length} overridden · ${problems.length} need attention${verbose ? '' : ' (--all lists plain JS packages too)'}`,
  )
  return problems.length > 0 ? 1 : 0
}
