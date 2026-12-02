/**
 * A change to one source file of a package, made as the file is loaded. It must change the file: one that no longer
 * matches after an upgrade is an error, not a silent no-op.
 */
export type SourcePatch = {
  /** The file, relative to the package's root (`dist/exports/View/index.js`), or a pattern over that path. */
  file: string | RegExp
  replace: (source: string) => string
}

/**
 * What web-sim does to one range of a package's versions. Paths to replacement files are relative to the file that
 * defines the override.
 *
 * Replacement files are compiled as if they sat where the file they replace sits, so their relative and bare imports
 * resolve from inside the package. `web-sim:original` imports the file being replaced, and `web-sim/runtime` the
 * simulator's state (the device, insets, appearance).
 */
export type OverrideRule = {
  /** A semver range, matched against the installed version of the package that each import reaches. */
  versions: string
  /** A file that replaces the package's entry point. */
  replace?: string
  /** Files that replace files of the package, keyed by their path from the package's root. */
  files?: Record<string, string>
  /** Changes to the package's own source files. */
  patch?: SourcePatch[]
  /** Replace the whole package with a stub where every call does nothing: for native-only modules with no web build. */
  stub?: boolean
  /**
   * `'device'`: the package sees the simulated device's platform, as app code does. Its `react-native` import gets a
   * `Platform` that reports `ios` or `android` (with `Platform.select` and `Platform.Version` to match) and its
   * `process.env.EXPO_OS` is the device's platform. It still loads its web files (`.web.js`, then plain), so no
   * native module is reached. `{ device: [...] }` limits that to some of its files: paths from the package's root,
   * where one ending in `/` covers a folder, or patterns over that path.
   *
   * For packages whose platform branches are look and feel (sizes, fonts, layout), not for ones whose
   * `Platform.OS === 'web'` checks pick the only path that works in a browser.
   */
  platform?: 'device' | { device: (string | RegExp)[] }
  /** Why this override exists, shown by `web-sim doctor`. */
  note?: string
}

export type PackageOverrides = {
  package: string
  rules: OverrideRule[]
}

/**
 * Overrides for one package. The first rule whose range matches the installed version applies; a version no rule
 * matches gets a warning, so an upgrade past what an override knows is visible.
 */
export function defineOverrides(packageName: string, rules: OverrideRule[]): PackageOverrides {
  return { package: packageName, rules }
}
