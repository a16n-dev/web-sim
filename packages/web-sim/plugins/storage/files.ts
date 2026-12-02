import { app, getHost, getState, plugin, sessionValue } from 'web-sim/runtime'
import { INITIAL_STORAGE, type StorageState } from './state.ts'

/**
 * The phone's file system: the store behind expo-file-system's override (both of its APIs) and the storage panel.
 *
 * Files live in memory on the shell, so every copy of this module, every reload of the app and the panel see the same
 * files, and the native API's synchronous calls (`exists`, `textSync`, `list()`) can answer at once. Each change is
 * written through to IndexedDB (`web-sim:expo-file-system:<app slug>`), which fills the memory again when the shell
 * reloads, and bumps the storage plugin's revision, so the panel redraws. The async calls wait for the load; the sync
 * ones see what has loaded so far.
 *
 * Paths are the device's own: the app's container under `/var/mobile/Containers/Data/Application/<id>` on iOS,
 * `/data/user/0/<package>` on Android.
 */

export type Node = { kind: 'file' | 'directory'; data?: Uint8Array; created: number; modified: number }

type Store = {
  nodes: Map<string, Node>
  ready: Promise<void>
  db: Promise<IDBDatabase | null>
}

// ---------------------------------------------------------------------------------------------------------------
// Where things are

export function hash(text: string, seed: number): number {
  let h = seed
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 2654435761)
  }
  return (h ^ (h >>> 16)) >>> 0
}

/** A UUID that is the same for an app every time, as its container's is until it is reinstalled. */
export function containerId(salt: string): string {
  const hex = [1, 2, 3, 4].map((seed) => hash(app().slug + salt, seed).toString(16).padStart(8, '0')).join('').toUpperCase()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-A${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export function packageName(): string {
  const config = app().config ?? {}
  return config.android?.package ?? config.ios?.bundleIdentifier ?? app().bundleId
}

export function roots(): { document: string; cache: string; bundle: string } {
  if (getState().device.platform === 'ios') {
    const container = `/var/mobile/Containers/Data/Application/${containerId('data')}`
    return {
      document: `${container}/Documents`,
      cache: `${container}/Library/Caches`,
      bundle: `/var/containers/Bundle/Application/${containerId('bundle')}/${app().name.replace(/[^\w.-]/g, '')}.app`,
    }
  }
  const data = `/data/user/0/${packageName()}`
  return { document: `${data}/files`, cache: `${data}/cache`, bundle: '/android_asset' }
}

/** A `file://` URI, or a path, as a normalised absolute path: decoded, no trailing slash, no `.` or `..`. */
export function toPath(uri: string): string {
  let path = uri.replace(/^file:\/\//, '').replace(/^asset:\/\//, '/android_asset')
  try {
    path = decodeURIComponent(path)
  } catch {
    // Already decoded.
  }
  const parts: string[] = []
  for (const part of path.split('/')) {
    if (part === '' || part === '.') {
      continue
    }
    if (part === '..') {
      parts.pop()
    } else {
      parts.push(part)
    }
  }
  return `/${parts.join('/')}`
}

export function toUri(path: string, directory: boolean): string {
  const encoded = path.split('/').map(encodeURIComponent).join('/')
  return `file://${encoded}${directory && path !== '/' ? '/' : ''}`
}

export function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/')) || '/'
}

export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

// ---------------------------------------------------------------------------------------------------------------
// The store

export function store(): Store {
  return sessionValue(`expo-file-system:${app().slug}`, () => {
    const nodes = new Map<string, Node>()
    const db = openDatabase()
    const ready = db.then((database) => (database === null ? undefined : hydrate(database, nodes))).then(changed)
    return { nodes, db, ready }
  })
}

export function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = getHostWindow().indexedDB.open(`web-sim:expo-file-system:${app().slug}`, 1)
      request.onupgradeneeded = () => request.result.createObjectStore('nodes')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

/** The shell's window, which outlives the app's, so the database connection does too. */
export function getHostWindow(): Window {
  try {
    return window.parent.__webSimHost === getHost() ? window.parent : window
  } catch {
    return window
  }
}

export function hydrate(database: IDBDatabase, nodes: Map<string, Node>): Promise<void> {
  return new Promise((resolve) => {
    const request = database.transaction('nodes').objectStore('nodes').openCursor()
    request.onsuccess = () => {
      const cursor = request.result
      if (cursor === null) {
        resolve()
        return
      }
      // A change made before the stored files loaded is newer than them.
      if (!nodes.has(cursor.key as string)) {
        nodes.set(cursor.key as string, cursor.value as Node)
      }
      cursor.continue()
    }
    request.onerror = () => resolve()
  })
}

/** Tells the panel the files changed. */
function changed(): void {
  const storage = plugin<StorageState>('storage', INITIAL_STORAGE)
  storage.set({ files: storage.get().files + 1 })
}

/** Writes changes through to IndexedDB. A null node deletes. */
export function persist(changes: [string, Node | null][]): void {
  changed()
  void store().db.then((database) => {
    if (database === null || changes.length === 0) {
      return
    }
    const objects = database.transaction('nodes', 'readwrite').objectStore('nodes')
    for (const [path, node] of changes) {
      if (node === null) {
        objects.delete(path)
      } else {
        objects.put(node, path)
      }
    }
  })
}

/** Deletes every file, as uninstalling the app does. */
export function clearFiles(): void {
  store().nodes.clear()
  changed()
  void store().db.then((database) => database?.transaction('nodes', 'readwrite').objectStore('nodes').clear())
}

/** The roots and the folders above them exist without being created, as the OS made them. */
export function isSystemDirectory(path: string): boolean {
  return Object.values(roots()).some((root) => root === path || root.startsWith(`${path}/`)) || path === '/'
}

export function node(path: string): Node | undefined {
  return store().nodes.get(path)
}

export function isFile(path: string): boolean {
  return node(path)?.kind === 'file'
}

export function isDirectory(path: string): boolean {
  return node(path)?.kind === 'directory' || isSystemDirectory(path)
}

export function exists(path: string): boolean {
  return store().nodes.has(path) || isSystemDirectory(path)
}

/** Every path inside a directory, at any depth. */
export function descendants(path: string): string[] {
  const prefix = path === '/' ? '/' : `${path}/`
  return [...store().nodes.keys()].filter((candidate) => candidate.startsWith(prefix))
}

export function children(path: string): string[] {
  const prefix = path === '/' ? '/' : `${path}/`
  const names = new Set<string>()
  for (const candidate of store().nodes.keys()) {
    if (candidate.startsWith(prefix)) {
      names.add(candidate.slice(prefix.length).split('/')[0])
    }
  }
  // System folders show inside their parents too.
  for (const root of Object.values(roots())) {
    if (root.startsWith(prefix)) {
      names.add(root.slice(prefix.length).split('/')[0])
    }
  }
  return [...names].sort().map((name) => `${prefix}${name}`)
}

export function requireParent(path: string, intermediates = false): void {
  const parent = parentOf(path)
  if (isDirectory(parent)) {
    return
  }
  if (isFile(parent) || !intermediates) {
    throw new Error(`The parent directory of '${toUri(path, false)}' does not exist`)
  }
  makeDirectory(parent, true)
}

export function makeDirectory(path: string, intermediates: boolean): void {
  requireParent(path, intermediates)
  if (!exists(path)) {
    const now = Date.now()
    const created: Node = { kind: 'directory', created: now, modified: now }
    store().nodes.set(path, created)
    persist([[path, created]])
  }
}

export function writeFile(path: string, data: Uint8Array, append = false): void {
  if (isDirectory(path)) {
    throw new Error(`'${toUri(path, true)}' is a directory`)
  }
  requireParent(path)
  const now = Date.now()
  const previous = node(path)
  const contents = append && previous?.data ? concat(previous.data, data) : data.slice()
  const written: Node = { kind: 'file', data: contents, created: previous?.created ?? now, modified: now }
  store().nodes.set(path, written)
  persist([[path, written]])
}

export function readFile(path: string): Uint8Array {
  const file = node(path)
  if (file?.kind !== 'file') {
    throw new Error(`Unable to read '${toUri(path, false)}': the file does not exist`)
  }
  return file.data ?? new Uint8Array()
}

export function remove(path: string): void {
  if (isSystemDirectory(path)) {
    throw new Error(`'${toUri(path, true)}' cannot be deleted`)
  }
  const paths = [path, ...descendants(path)]
  paths.forEach((each) => store().nodes.delete(each))
  persist(paths.map((each) => [each, null]))
}

export function copy(from: string, to: string, overwrite: boolean): void {
  if (!exists(from)) {
    throw new Error(`'${toUri(from, false)}' does not exist`)
  }
  if (to === from || to.startsWith(`${from}/`)) {
    throw new Error(`Cannot copy '${toUri(from, false)}' into itself`)
  }
  if (exists(to)) {
    if (!overwrite) {
      throw new Error(`'${toUri(to, false)}' already exists`)
    }
    remove(to)
  }
  requireParent(to)
  const changes: [string, Node][] = []
  for (const source of [from, ...descendants(from)]) {
    const original = node(source) ?? { kind: 'directory', created: Date.now(), modified: Date.now() }
    const target = to + source.slice(from.length)
    const copied: Node = { ...original, data: original.data?.slice() }
    store().nodes.set(target, copied)
    changes.push([target, copied])
  }
  persist(changes)
}

export function move(from: string, to: string, overwrite: boolean): void {
  copy(from, to, overwrite)
  remove(from)
}

export function size(path: string): number {
  if (isFile(path)) {
    return readFile(path).length
  }
  return descendants(path).reduce((total, each) => total + (node(each)?.data?.length ?? 0), 0)
}

/** A copy made in the app's realm, so `instanceof Uint8Array` and `.buffer` behave in app code. */
export function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copied = new Uint8Array(bytes.length)
  copied.set(bytes)
  return copied
}

export function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const joined = new Uint8Array(a.length + b.length)
  joined.set(a)
  joined.set(b, a.length)
  return joined
}

// ---------------------------------------------------------------------------------------------------------------
// Encodings

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

export function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64.replace(/^data:[^,]*,/, '').replace(/\s/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes
}

const MIME_TYPES: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', html: 'text/html', css: 'text/css', csv: 'text/csv', json: 'application/json',
  js: 'text/javascript', xml: 'application/xml', pdf: 'application/pdf', zip: 'application/zip', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime',
}

export function mimeType(path: string): string {
  const extension = nameOf(path).split('.').pop()?.toLowerCase() ?? ''
  return MIME_TYPES[extension] ?? 'application/octet-stream'
}
