import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import semver from 'semver'
import type { OverrideRule, PackageOverrides, SourcePatch } from './define.ts'
import { RN_APP_SHIM, RUNTIME_ENTRY } from '../paths.ts'
import { entryFiles, type PackageInfo, packageOfFile } from './packages.ts'

export const DEFINITION_FILE = 'overrides.ts'

export type OverrideOrigin = 'project' | 'built-in' | 'config'

export type LoadedRule = OverrideRule & {
  origin: OverrideOrigin
  /** The file the rule was defined in, which its paths are relative to. */
  definedIn: string
}

/**
 * What loading one file of a package turns into.
 */
export type FileOverride =
  | { kind: 'replace'; file: string; rule: LoadedRule; info: PackageInfo }
  | { kind: 'stub'; rule: LoadedRule; info: PackageInfo }
  | { kind: 'patch'; patches: SourcePatch[]; rule: LoadedRule; info: PackageInfo; relative: string }

export type Warning = { package: string; version: string; message: string }

export class OverrideRegistry {
  private readonly byPackage = new Map<string, LoadedRule[]>()
  private readonly ruleCache = new Map<string, LoadedRule | null>()
  private readonly entryCache = new Map<string, Set<string>>()
  readonly warnings = new Map<string, Warning>()
  /** Every file the overrides are made of, for the pre-bundle's hash and the watcher. */
  readonly files: string[] = []
  /** Packages the project's config says see the device's platform, for any version. */
  devicePlatformPackages = new Set<string>()
  private readonly devicePlatformCache = new Map<string, boolean>()
  onWarning: (warning: Warning) => void = () => undefined

  static async load(dirs: { dir: string; origin: OverrideOrigin }[], extra: PackageOverrides[] = []) {
    const registry = new OverrideRegistry()
    for (const { dir, origin } of dirs) {
      if (!existsSync(dir)) {
        continue
      }
      for (const file of walk(dir)) {
        registry.files.push(file)
        if (path.basename(file) !== DEFINITION_FILE) {
          continue
        }
        // A query per load, because the dev server reloads overrides in the same process and Node caches modules
        // by URL: without it, a restart after an edit would hash the new file but run the old one.
        const module = (await import(`${pathToFileURL(file).href}?v=${Date.now()}`)) as { default?: PackageOverrides | PackageOverrides[] }
        const definitions = Array.isArray(module.default) ? module.default : [module.default]
        for (const definition of definitions) {
          if (definition === undefined || typeof definition.package !== 'string') {
            throw new Error(`${file} must default-export defineOverrides(...)`)
          }
          registry.add(definition, origin, file)
        }
      }
    }
    for (const definition of extra) {
      registry.add(definition, 'config', '')
    }
    return registry
  }

  /** Counts a folder's files in the hash: a plugin's modules its overrides import. */
  addHashedDir(dir: string): void {
    for (const file of walk(dir)) {
      if (!this.files.includes(file)) {
        this.files.push(file)
      }
    }
  }

  private add(definition: PackageOverrides, origin: OverrideOrigin, definedIn: string) {
    for (const rule of definition.rules) {
      if (semver.validRange(rule.versions) === null) {
        throw new Error(`${definedIn || 'web-sim.config'}: '${rule.versions}' is not a semver range`)
      }
    }
    const rules = this.byPackage.get(definition.package) ?? []
    const loaded = definition.rules.map((rule) => ({ ...rule, origin, definedIn }))
    // Project and config rules are tried before built-in ones.
    this.byPackage.set(definition.package, origin === 'built-in' ? [...rules, ...loaded] : [...loaded, ...rules])
  }

  packages(): string[] {
    return [...this.byPackage.keys()]
  }

  rulesFor(name: string): LoadedRule[] {
    return this.byPackage.get(name) ?? []
  }

  /**
   * The rule for an installed copy of a package, or null when it has none. A package with overrides but none for
   * this version is warned about once.
   */
  ruleFor(info: PackageInfo): LoadedRule | null {
    const key = `${info.name}@${info.version}`
    if (this.ruleCache.has(key)) {
      return this.ruleCache.get(key)!
    }
    const rules = this.byPackage.get(info.name)
    let match: LoadedRule | null = null
    if (rules !== undefined) {
      match = rules.find((rule) => semver.satisfies(info.version, rule.versions, { includePrerelease: true })) ?? null
      if (match === null) {
        const warning = {
          package: info.name,
          version: info.version,
          message: `${key} has overrides for ${rules.map((rule) => `'${rule.versions}'`).join(', ')} but none for this version, so it runs unchanged`,
        }
        this.warnings.set(key, warning)
        this.onWarning(warning)
      }
    }
    this.ruleCache.set(key, match)
    return match
  }

  /**
   * What loading `file` should give instead of its contents, if anything.
   */
  overrideForFile(file: string): FileOverride | null {
    if (!file.includes(`${path.sep}node_modules${path.sep}`)) {
      return null
    }
    const owner = packageOfFile(file)
    if (owner === null) {
      return null
    }
    const { info, relative } = owner
    const rule = this.ruleFor(info)
    if (rule === null) {
      return null
    }
    if (rule.stub) {
      return { kind: 'stub', rule, info }
    }
    const replacement = rule.files?.[relative]
    if (replacement !== undefined) {
      return { kind: 'replace', file: resolveFrom(rule, replacement), rule, info }
    }
    if (rule.replace !== undefined && this.entriesOf(info).has(file)) {
      return { kind: 'replace', file: resolveFrom(rule, rule.replace), rule, info }
    }
    const patches = (rule.patch ?? []).filter((patch) =>
      typeof patch.file === 'string' ? patch.file === relative : patch.file.test(relative),
    )
    if (patches.length > 0) {
      return { kind: 'patch', patches, rule, info, relative }
    }
    return null
  }

  /**
   * Whether a dependency's file sees the simulated device's platform rather than `web`: its package is listed in the
   * config's `devicePlatform`, or the rule for its version has `platform: 'device'` covering it.
   */
  seesDevicePlatform(file: string): boolean {
    let sees = this.devicePlatformCache.get(file)
    if (sees === undefined) {
      sees = this.computeDevicePlatform(file)
      this.devicePlatformCache.set(file, sees)
    }
    return sees
  }

  private computeDevicePlatform(file: string): boolean {
    if (!file.includes(`${path.sep}node_modules${path.sep}`)) {
      return false
    }
    const owner = packageOfFile(file)
    if (owner === null) {
      return false
    }
    if (this.devicePlatformPackages.has(owner.info.name)) {
      return true
    }
    const platform = this.byPackage.has(owner.info.name) ? this.ruleFor(owner.info)?.platform : undefined
    if (platform === undefined) {
      return false
    }
    if (platform === 'device') {
      return true
    }
    return platform.device.some((pattern) =>
      typeof pattern === 'string'
        ? pattern.endsWith('/')
          ? owner.relative.startsWith(pattern)
          : owner.relative === pattern
        : pattern.test(owner.relative),
    )
  }

  private entriesOf(info: PackageInfo): Set<string> {
    let entries = this.entryCache.get(info.dir)
    if (entries === undefined) {
      entries = new Set(entryFiles(info))
      this.entryCache.set(info.dir, entries)
    }
    return entries
  }

  /**
   * A hash of everything that changes what the pre-bundle holds, so an edited override rebuilds it.
   */
  hash(): string {
    const hash = createHash('sha256')
    // The code that applies overrides, and the `react-native` shims, decide what the pre-bundle holds too.
    // Overrides bundle `web-sim/runtime` into the dependencies they replace, so it is part of what they are.
    const runtime = [...walk(path.dirname(RUNTIME_ENTRY)), ...walk(path.dirname(RN_APP_SHIM)), ...walk(import.meta.dirname)]
    for (const file of [...this.files, ...runtime].sort()) {
      hash.update(file)
      hash.update(readFileSync(file))
    }
    for (const [name, rules] of this.byPackage) {
      if (rules.some((rule) => rule.origin === 'config')) {
        hash.update(name + JSON.stringify(rules, (_, value) => (typeof value === 'function' ? String(value) : value)))
      }
    }
    hash.update(JSON.stringify([...this.devicePlatformPackages].sort()))
    return hash.digest('hex').slice(0, 10)
  }
}

export function applyPatches(source: string, override: Extract<FileOverride, { kind: 'patch' }>): string {
  return override.patches.reduce((current, patch) => {
    const next = patch.replace(current)
    if (next === current) {
      throw new Error(
        `web-sim: a patch for ${override.info.name}@${override.info.version} (${override.relative}, from ${override.rule.definedIn || 'web-sim.config'}) no longer changes the file. Update the override, or narrow its 'versions'.`,
      )
    }
    return next
  }, source)
}

function resolveFrom(rule: LoadedRule, file: string): string {
  return path.resolve(path.dirname(rule.definedIn), file)
}

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) {
      yield* walk(full)
    } else if (/\.(tsx?|jsx?|mjs|css)$/.test(entry)) {
      yield full
    }
  }
}
