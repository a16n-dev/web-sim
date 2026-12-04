import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import type { BundledFont, BundledFonts } from '../runtime/index.ts'

/**
 * The fonts a native build of the app embeds, as `@font-face` rules for the simulated platform, so the app's custom
 * fonts draw whether or not they are installed on the computer. Fonts the app loads at runtime (`useFonts`,
 * `Font.loadAsync`) need nothing here: expo-font's web build registers those itself.
 *
 * Each platform names an embedded font its own way, and a family resolves here as it does on that platform:
 *
 * - iOS reads the names inside the file. `fontFamily` is a family name (with `fontWeight` and `fontStyle` picking the
 *   face), or one face's PostScript or full name. The files come from expo-font's config plugin (`fonts`,
 *   `ios.fonts`) and from `UIAppFonts` in the native project's `Info.plist`, which any other plugin writes to.
 * - Android names a font by its file: `assets/fonts/Inter.ttf` is `Inter`, and `Inter_bold.ttf`, `Inter_italic.ttf`
 *   and `Inter_bold_italic.ttf` are its other styles. A family registered with `ReactFontManager.addCustomFont` (in
 *   `MainApplication`, as expo-font's object syntax does) takes its name from that call and its faces from the
 *   `res/font` XML it points at.
 *
 * An app without a native project for a platform (continuous native generation) may embed fonts through a config
 * plugin web-sim can't run. When expo-font's plugin lists none for that platform either, the font files in the
 * project (outside `node_modules`, build output and hidden folders) count as embedded.
 */
export function readBundledFonts(root: string, expo: Record<string, any>, base: string): BundledFonts {
  const files = new FontFileIndex(root)
  const plugin = expoFontOptions(expo)
  const resolve = (entry: string) => resolveFontPaths(entry, root)

  const ios = new FaceList(root, base)
  const iosFiles = new Set<string>()
  for (const entry of [...(plugin.fonts ?? []), ...(plugin.ios?.fonts ?? [])]) {
    if (typeof entry === 'string') {
      resolve(entry).forEach((file) => iosFiles.add(file))
    }
  }
  const iosProject = path.join(root, 'ios')
  const appFonts = [...asStrings(expo.ios?.infoPlist?.UIAppFonts), ...(existsSync(iosProject) ? infoPlistFonts(iosProject) : [])]
  for (const name of appFonts) {
    const file = files.find(name, iosProject)
    if (file !== undefined) {
      iosFiles.add(file)
    }
  }
  if (!existsSync(iosProject) && iosFiles.size === 0) {
    files.outsideNativeProjects().forEach((file) => iosFiles.add(file))
  }
  for (const file of iosFiles) {
    ios.addIos(file)
  }

  const android = new FaceList(root, base)
  const androidProject = path.join(root, 'android')
  for (const entry of [...(plugin.fonts ?? []), ...(plugin.android?.fonts ?? [])]) {
    if (typeof entry === 'string') {
      resolve(entry).forEach((file) => android.addAndroidAsset(file))
    } else if (entry !== null && typeof entry === 'object' && typeof (entry as FontObject).fontFamily === 'string') {
      const font = entry as FontObject & { fontFamily: string }
      for (const definition of Array.isArray(font.fontDefinitions) ? font.fontDefinitions : []) {
        const file = definition?.path ?? font.path
        if (typeof file === 'string') {
          resolve(file).forEach((resolved) => android.add(font.fontFamily, resolved, String(definition.weight ?? 400), definition.style === 'italic' ? 'italic' : 'normal'))
        }
      }
    }
  }
  if (existsSync(androidProject)) {
    const main = path.join(androidProject, 'app', 'src', 'main')
    for (const file of listFonts(path.join(main, 'assets', 'fonts'))) {
      android.addAndroidAsset(file)
    }
    for (const [family, resource] of customFonts(main)) {
      for (const face of resourceFontFaces(path.join(main, 'res', 'font'), resource)) {
        android.add(family, face.file, face.weight, face.style)
      }
    }
  } else if (android.faces.length === 0) {
    files.outsideNativeProjects().forEach((file) => android.addAndroidAsset(file))
  }

  return { ios: ios.faces, android: android.faces }
}

type FontObject = { fontFamily?: string; path?: string; fontDefinitions?: { path?: string; weight?: number; style?: string }[] }
type ExpoFontOptions = { fonts?: unknown[]; ios?: { fonts?: unknown[] }; android?: { fonts?: unknown[] } }

function expoFontOptions(expo: Record<string, any>): ExpoFontOptions {
  const plugins: unknown[] = Array.isArray(expo.plugins) ? expo.plugins : []
  const entry = plugins.find((plugin) => Array.isArray(plugin) && plugin[0] === 'expo-font')
  return Array.isArray(entry) && entry[1] !== null && typeof entry[1] === 'object' ? (entry[1] as ExpoFontOptions) : {}
}

const asStrings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])

const FONT_EXTENSIONS = ['.ttf', '.otf', '.woff', '.woff2']
const isFont = (file: string) => FONT_EXTENSIONS.includes(path.extname(file).toLowerCase())

function listFonts(dir: string): string[] {
  return existsSync(dir) ? readdirSync(dir).filter(isFont).map((name) => path.join(dir, name)) : []
}

/** A path as expo-font's plugin resolves it: relative to the project, else as a package path; a folder is its fonts. */
function resolveFontPaths(entry: string, root: string): string[] {
  let file = path.resolve(root, entry)
  if (!existsSync(file)) {
    try {
      file = createRequire(path.join(root, 'package.json')).resolve(entry)
    } catch {
      console.warn(`web-sim: expo-font's config plugin lists ${entry}, which doesn't exist`)
      return []
    }
  }
  return statSync(file).isDirectory() ? listFonts(file) : isFont(file) ? [file] : []
}

/** The font files `UIAppFonts` lists, from each `Info.plist` in the iOS project. */
function infoPlistFonts(iosProject: string): string[] {
  const names: string[] = []
  for (const entry of readdirSync(iosProject, { withFileTypes: true })) {
    const plist = path.join(iosProject, entry.name, 'Info.plist')
    if (!entry.isDirectory() || entry.name === 'Pods' || !existsSync(plist)) {
      continue
    }
    const array = /<key>UIAppFonts<\/key>\s*<array>([\s\S]*?)<\/array>/.exec(readFileSync(plist, 'utf8'))
    for (const [, name] of array?.[1].matchAll(/<string>([^<]+)<\/string>/g) ?? []) {
      names.push(name.trim())
    }
  }
  return names
}

/** The families `MainApplication` registers with `ReactFontManager.addCustomFont`, and the font resource of each. */
function customFonts(main: string): [string, string][] {
  const found: [string, string][] = []
  const visit = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        visit(file)
      } else if (/^MainApplication\.(kt|java)$/.test(entry.name)) {
        for (const [, family, resource] of readFileSync(file, 'utf8').matchAll(/addCustomFont\(\s*[\w.]+\s*,\s*"([^"]+)"\s*,\s*R\.font\.(\w+)\s*\)/g)) {
          found.push([family, resource])
        }
      }
    }
  }
  const sources = [path.join(main, 'java'), path.join(main, 'kotlin')].filter(existsSync)
  sources.forEach(visit)
  return found
}

/** A `res/font` resource's faces: the `<font>`s of its XML font family, or the one font file of that name. */
function resourceFontFaces(resDir: string, resource: string): { file: string; weight: string; style: 'normal' | 'italic' }[] {
  const xml = path.join(resDir, `${resource}.xml`)
  if (!existsSync(xml)) {
    const file = listFonts(resDir).find((candidate) => path.parse(candidate).name === resource)
    return file === undefined ? [] : [{ file, weight: '400', style: 'normal' }]
  }
  const faces: { file: string; weight: string; style: 'normal' | 'italic' }[] = []
  for (const [tag] of readFileSync(xml, 'utf8').matchAll(/<font\b[^>]*>/g)) {
    const attribute = (name: string) => new RegExp(`(?:app|android):${name}="([^"]*)"`).exec(tag)?.[1]
    const name = attribute('font')?.replace(/^@font\//, '')
    const file = listFonts(resDir).find((candidate) => path.parse(candidate).name === name)
    if (file !== undefined) {
      faces.push({ file, weight: attribute('fontWeight') ?? '400', style: attribute('fontStyle') === 'italic' ? 'italic' : 'normal' })
    }
  }
  return faces
}

const SKIPPED_DIRS = new Set(['node_modules', 'Pods', 'build', 'dist', 'DerivedData'])

/** The font files in the project, outside `node_modules`, build output and hidden folders. */
class FontFileIndex {
  private files: string[] | null = null
  private readonly root: string

  constructor(root: string) {
    this.root = root
  }

  private all(): string[] {
    if (this.files === null) {
      this.files = []
      const visit = (dir: string, depth: number) => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          if (entry.name.startsWith('.') || SKIPPED_DIRS.has(entry.name)) {
            continue
          }
          const file = path.join(dir, entry.name)
          if (entry.isDirectory() && depth < 8) {
            visit(file, depth + 1)
          } else if (entry.isFile() && isFont(entry.name)) {
            this.files!.push(file)
          }
        }
      }
      visit(this.root, 0)
    }
    return this.files
  }

  /** A file by its name, as Xcode bundles it: one in the iOS project first, then one outside the Android project. */
  find(name: string, iosProject: string): string | undefined {
    const matches = this.all().filter((file) => path.basename(file) === name)
    const android = path.join(this.root, 'android') + path.sep
    return matches.find((file) => file.startsWith(iosProject + path.sep)) ?? matches.find((file) => !file.startsWith(android)) ?? matches[0]
  }

  outsideNativeProjects(): string[] {
    const native = ['ios', 'android'].map((dir) => path.join(this.root, dir) + path.sep)
    return this.all().filter((file) => !native.some((dir) => file.startsWith(dir)))
  }
}

/** Android's suffixes for an asset font's other styles: `Inter_bold.ttf` is `Inter` in bold. */
const ASSET_STYLES: [string, string, 'normal' | 'italic'][] = [
  ['_bold_italic', '700', 'italic'],
  ['_bold', '700', 'normal'],
  ['_italic', '400', 'italic'],
]

class FaceList {
  readonly faces: BundledFont[] = []
  private readonly root: string
  private readonly base: string

  constructor(root: string, base: string) {
    this.root = root
    this.base = base
  }

  add(family: string, file: string, weight: string, style: 'normal' | 'italic'): void {
    const url = this.url(file)
    if (!this.faces.some((face) => face.family === family && face.weight === weight && face.style === style)) {
      this.faces.push({ family, url, weight, style })
    }
  }

  /**
   * An iOS font by the names in it. Its family (the typographic family, and the legacy one where they differ) picks
   * a face by weight and style. Its PostScript and full names are that one face, whatever the weight asked for.
   */
  addIos(file: string): void {
    const font = readFontNames(file)
    if (font === null) {
      console.warn(`web-sim: could not read the names in ${path.relative(this.root, file)}, so it isn't loaded`)
      return
    }
    const families = new Set([font.typographicFamily, font.family].filter((name): name is string => name !== undefined))
    for (const family of families) {
      this.add(family, file, String(font.weight), font.italic ? 'italic' : 'normal')
    }
    for (const name of [font.postScriptName, font.fullName]) {
      if (name !== undefined && !families.has(name)) {
        this.add(name, file, '1 1000', font.italic ? 'italic' : 'normal')
      }
    }
  }

  /** An Android asset font, named by its file. */
  addAndroidAsset(file: string): void {
    if (!['.ttf', '.otf'].includes(path.extname(file).toLowerCase())) {
      return
    }
    const name = path.parse(file).name
    this.add(name, file, '400', 'normal')
    const styled = ASSET_STYLES.find(([suffix]) => name.endsWith(suffix) && name.length > suffix.length)
    if (styled !== undefined) {
      this.add(name.slice(0, -styled[0].length), file, styled[1], styled[2])
    }
  }

  /** Where the dev server serves a file: from the project, or through `@fs/` when it is outside (a monorepo's). */
  private url(file: string): string {
    const relative = path.relative(this.root, file)
    const outside = relative.startsWith('..') || path.isAbsolute(relative)
    return encodeURI(`${this.base}${outside ? `@fs${file.split(path.sep).join('/')}` : relative.split(path.sep).join('/')}`)
  }
}

type FontNames = {
  family?: string
  typographicFamily?: string
  fullName?: string
  postScriptName?: string
  weight: number
  italic: boolean
}

/** The names, weight and slant of a TrueType, OpenType or WOFF font, from its `name`, `OS/2` and `head` tables. */
export function readFontNames(file: string): FontNames | null {
  try {
    const tables = readTables(readFileSync(file))
    const name = tables.get('name')
    if (name === undefined) {
      return null
    }
    const names = readNameTable(name)
    const os2 = tables.get('OS/2')
    const head = tables.get('head')
    const weight = os2 !== undefined && os2.length >= 6 ? os2.readUInt16BE(4) : 400
    const italic = (os2 !== undefined && os2.length >= 64 && (os2.readUInt16BE(62) & 1) !== 0) || (head !== undefined && head.length >= 46 && (head.readUInt16BE(44) & 2) !== 0)
    return {
      family: names.get(1),
      typographicFamily: names.get(16),
      fullName: names.get(4),
      postScriptName: names.get(6),
      weight: Math.min(1000, Math.max(1, weight || 400)),
      italic,
    }
  } catch {
    return null
  }
}

function readTables(data: Buffer): Map<string, Buffer> {
  const tables = new Map<string, Buffer>()
  const signature = data.toString('latin1', 0, 4)
  if (signature === 'wOFF') {
    const count = data.readUInt16BE(12)
    for (let i = 0; i < count; i++) {
      const record = 44 + i * 20
      const tag = data.toString('latin1', record, record + 4)
      const offset = data.readUInt32BE(record + 4)
      const compressed = data.readUInt32BE(record + 8)
      const length = data.readUInt32BE(record + 12)
      const bytes = data.subarray(offset, offset + compressed)
      tables.set(tag, compressed < length ? inflateSync(bytes) : bytes)
    }
    return tables
  }
  if (signature !== '\0\x01\0\0' && signature !== 'OTTO' && signature !== 'true') {
    // WOFF2's tables are one Brotli stream with its own directory format, and a collection holds several fonts.
    return tables
  }
  const count = data.readUInt16BE(4)
  for (let i = 0; i < count; i++) {
    const record = 12 + i * 16
    const offset = data.readUInt32BE(record + 8)
    tables.set(data.toString('latin1', record, record + 4), data.subarray(offset, offset + data.readUInt32BE(record + 12)))
  }
  return tables
}

/** Name IDs to strings, preferring Windows US English (UTF-16), then any Windows Unicode, then Mac Roman. */
function readNameTable(table: Buffer): Map<number, string> {
  const count = table.readUInt16BE(2)
  const strings = table.readUInt16BE(4)
  const ranked = new Map<number, { rank: number; value: string }>()
  for (let i = 0; i < count; i++) {
    const record = 6 + i * 12
    const platform = table.readUInt16BE(record)
    const encoding = table.readUInt16BE(record + 2)
    const language = table.readUInt16BE(record + 4)
    const id = table.readUInt16BE(record + 6)
    const bytes = table.subarray(strings + table.readUInt16BE(record + 10), strings + table.readUInt16BE(record + 10) + table.readUInt16BE(record + 8))
    let rank: number
    let value: string
    if (platform === 3 && (encoding === 1 || encoding === 10)) {
      rank = language === 0x409 ? 0 : 1
      value = Buffer.from(bytes).swap16().toString('utf16le')
    } else if (platform === 0) {
      rank = 2
      value = Buffer.from(bytes).swap16().toString('utf16le')
    } else if (platform === 1 && encoding === 0) {
      rank = 3
      value = bytes.toString('latin1')
    } else {
      continue
    }
    const current = ranked.get(id)
    if (value.trim() !== '' && (current === undefined || rank < current.rank)) {
      ranked.set(id, { rank, value: value.trim() })
    }
  }
  return new Map([...ranked].map(([id, { value }]) => [id, value]))
}
