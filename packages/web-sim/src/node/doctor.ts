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
        rule.platform === 'device' && 'sees the device platform',
        typeof rule.platform === 'object' && `${rule.platform.device.length} path(s) see the device platform`,
      ].filter(Boolean)
      rows.push({
        name,
        version: info.version,
        status: rule.stub ? 'stub' : 'override',
        detail: `${kinds.join(', ')} · ${rule.origin} '${rule.versions}'${rule.note ? ` · ${rule.note}` : ''}`,
      })
      continue
    }
    if (registry.devicePlatformPackages.has(name)) {
      rows.push({ name, version: info.version, status: 'override', detail: 'sees the device platform · devicePlatform in web-sim.config' })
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
    if (name === 'react-native') {
      rows.push({ name, version: info.version, status: 'native-web', detail: 'provided by react-native-web' })
      continue
    }
    const native = nativeKind(info)
    const web = native === null ? null : webSupport(info)
    if (native === null) {
      rows.push({ name, version: info.version, status: 'js', detail: '' })
    } else if (web !== null) {
      rows.push({ name, version: info.version, status: 'native-web', detail: `${native}, ${web}` })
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

/**
 * How a native package runs on the web, or null when nothing suggests it does. Packages show it in different ways:
 * a web build in `expo-module.config.json` or `browser`, `.web.js` files or `web` folders anywhere in their JS,
 * platform files (`.native.js`, `.ios.js`, `.android.js`) beside a plain file that is the web's fallback, using
 * react-native-web directly, or an Expo module whose JS works without its native half.
 */
function webSupport(info: PackageInfo): string | null {
  const expoConfig = path.join(info.dir, 'expo-module.config.json')
  if (existsSync(expoConfig)) {
    const config = JSON.parse(readFileSync(expoConfig, 'utf8')) as { platforms?: string[] }
    if (config.platforms?.includes('web')) {
      return 'ships a web build'
    }
  }
  if (typeof info.json.browser === 'string' || typeof info.json.browser === 'object') {
    return 'ships a browser build'
  }
  const scan = { webFiles: false, fallbacks: false, reactNativeWeb: false, optionalNative: false, requiredNative: false }
  for (const dir of jsRoots(info)) {
    scanJs(dir, 8, scan)
  }
  const dependencies = { ...(info.json.dependencies as object), ...(info.json.peerDependencies as object) }
  if (scan.webFiles) {
    return 'ships a web build'
  }
  if (scan.fallbacks) {
    return 'platform files with a web fallback'
  }
  if (scan.reactNativeWeb || 'react-native-web' in dependencies) {
    return 'runs on react-native-web'
  }
  if (scan.optionalNative && !scan.requiredNative) {
    return 'its JS runs without the native module, doing nothing'
  }
  return null
}

/** Where a package keeps its JS: its entry points' folders and the usual build folders. */
function jsRoots(info: PackageInfo): string[] {
  const entries = [info.json.main, info.json.module, info.json['react-native']]
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => path.dirname(path.join(info.dir, entry)))
  const roots = [...entries, ...['src', 'lib', 'build', 'dist'].map((name) => path.join(info.dir, name))]
    .filter((dir) => dir !== info.dir && existsSync(dir))
  // Nested roots (`lib/module` inside `lib`) are scanned once, through the outer one.
  const unique = [...new Set(roots)].filter((dir, _, all) => !all.some((other) => other !== dir && dir.startsWith(other + path.sep)))
  return unique.length > 0 ? unique : [info.dir]
}

const SKIP = new Set(['node_modules', 'ios', 'android', 'apple', 'jest', '__tests__', '__mocks__', 'typescript', 'plugin'])
const JS = /\.(js|mjs|cjs|jsx|ts|tsx)$/
const PLATFORM_FILE = /^(.*)\.(native|ios|android)\.(js|mjs|cjs|jsx|ts|tsx)$/

type Scan = { webFiles: boolean; fallbacks: boolean; reactNativeWeb: boolean; optionalNative: boolean; requiredNative: boolean }

function scanJs(dir: string, depth: number, scan: Scan): void {
  if (depth < 0 || scan.webFiles) {
    return
  }
  const entries = readdirSync(dir, { withFileTypes: true })
  const files = new Set(entries.filter((entry) => entry.isFile() && !entry.name.endsWith('.d.ts')).map((entry) => entry.name))
  for (const name of files) {
    if (/\.web\.(js|mjs|cjs|jsx|ts|tsx)$/.test(name)) {
      scan.webFiles = true
      return
    }
    const platformFile = PLATFORM_FILE.exec(name)
    if (platformFile !== null && [...files].some((other) => other.startsWith(`${platformFile[1]}.`) && JS.test(other) && !PLATFORM_FILE.test(other))) {
      scan.fallbacks = true
    }
    if (JS.test(name) && !PLATFORM_FILE.test(name) && !(scan.reactNativeWeb && scan.optionalNative && scan.requiredNative)) {
      const source = readFileSync(path.join(dir, name), 'utf8')
      scan.reactNativeWeb ||= /from ['"]react-native-web['"]|require\(['"]react-native-web['"]\)/.test(source)
      scan.optionalNative ||= source.includes('requireOptionalNativeModule(')
      scan.requiredNative ||= /requireNativeModule\(|TurboModuleRegistry\.getEnforcing\(/.test(source)
    }
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || SKIP.has(entry.name)) {
      continue
    }
    if (entry.name === 'web' && readdirSync(path.join(dir, entry.name)).some((name) => JS.test(name))) {
      scan.webFiles = true
      return
    }
    scanJs(path.join(dir, entry.name), depth - 1, scan)
  }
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
