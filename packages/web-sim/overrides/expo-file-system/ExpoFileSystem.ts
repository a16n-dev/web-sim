import { NativeModule, registerWebModule } from 'expo'
import { app, getHost, getState, hardware, sessionValue } from 'web-sim/runtime'

/**
 * The phone's file system, for the `File` / `Directory` / `Paths` API (and, through `fs` below, the legacy API).
 *
 * Files live in memory on the shell, so every copy of this module and every reload of the app sees the same files,
 * and the native API's synchronous calls (`exists`, `textSync`, `list()`) can answer at once. Each change is written
 * through to IndexedDB (`web-sim:expo-file-system:<app slug>`), which fills the memory again when the shell
 * reloads; the async calls wait for that, the sync ones see what has loaded so far.
 *
 * Paths are the device's own: the app's container under `/var/mobile/Containers/Data/Application/<id>` on iOS,
 * `/data/user/0/<package>` on Android.
 */

type Node = { kind: 'file' | 'directory'; data?: Uint8Array; created: number; modified: number }

type Store = {
  nodes: Map<string, Node>
  ready: Promise<void>
  db: Promise<IDBDatabase | null>
}

// ---------------------------------------------------------------------------------------------------------------
// Where things are

function hash(text: string, seed: number): number {
  let h = seed
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 2654435761)
  }
  return (h ^ (h >>> 16)) >>> 0
}

/** A UUID that is the same for an app every time, as its container's is until it is reinstalled. */
function containerId(salt: string): string {
  const hex = [1, 2, 3, 4].map((seed) => hash(app().slug + salt, seed).toString(16).padStart(8, '0')).join('').toUpperCase()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-A${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

function packageName(): string {
  const config = app().config ?? {}
  return config.android?.package ?? config.ios?.bundleIdentifier ?? app().bundleId
}

function roots(): { document: string; cache: string; bundle: string } {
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

function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/')) || '/'
}

function nameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1)
}

// ---------------------------------------------------------------------------------------------------------------
// The store

function store(): Store {
  return sessionValue(`expo-file-system:${app().slug}`, () => {
    const nodes = new Map<string, Node>()
    const db = openDatabase()
    const ready = db.then((database) => (database === null ? undefined : hydrate(database, nodes)))
    return { nodes, db, ready }
  })
}

function openDatabase(): Promise<IDBDatabase | null> {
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
function getHostWindow(): Window {
  try {
    return window.parent.__webSimHost === getHost() ? window.parent : window
  } catch {
    return window
  }
}

function hydrate(database: IDBDatabase, nodes: Map<string, Node>): Promise<void> {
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

/** Writes changes through to IndexedDB. A null node deletes. */
function persist(changes: [string, Node | null][]): void {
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

/** The roots and the folders above them exist without being created, as the OS made them. */
function isSystemDirectory(path: string): boolean {
  return Object.values(roots()).some((root) => root === path || root.startsWith(`${path}/`)) || path === '/'
}

function node(path: string): Node | undefined {
  return store().nodes.get(path)
}

function isFile(path: string): boolean {
  return node(path)?.kind === 'file'
}

function isDirectory(path: string): boolean {
  return node(path)?.kind === 'directory' || isSystemDirectory(path)
}

function exists(path: string): boolean {
  return store().nodes.has(path) || isSystemDirectory(path)
}

/** Every path inside a directory, at any depth. */
function descendants(path: string): string[] {
  const prefix = path === '/' ? '/' : `${path}/`
  return [...store().nodes.keys()].filter((candidate) => candidate.startsWith(prefix))
}

function children(path: string): string[] {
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

function requireParent(path: string, intermediates = false): void {
  const parent = parentOf(path)
  if (isDirectory(parent)) {
    return
  }
  if (isFile(parent) || !intermediates) {
    throw new Error(`The parent directory of '${toUri(path, false)}' does not exist`)
  }
  makeDirectory(parent, true)
}

function makeDirectory(path: string, intermediates: boolean): void {
  requireParent(path, intermediates)
  if (!exists(path)) {
    const now = Date.now()
    const created: Node = { kind: 'directory', created: now, modified: now }
    store().nodes.set(path, created)
    persist([[path, created]])
  }
}

function writeFile(path: string, data: Uint8Array, append = false): void {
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

function readFile(path: string): Uint8Array {
  const file = node(path)
  if (file?.kind !== 'file') {
    throw new Error(`Unable to read '${toUri(path, false)}': the file does not exist`)
  }
  return file.data ?? new Uint8Array()
}

function remove(path: string): void {
  if (isSystemDirectory(path)) {
    throw new Error(`'${toUri(path, true)}' cannot be deleted`)
  }
  const paths = [path, ...descendants(path)]
  paths.forEach((each) => store().nodes.delete(each))
  persist(paths.map((each) => [each, null]))
}

function copy(from: string, to: string, overwrite: boolean): void {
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

function move(from: string, to: string, overwrite: boolean): void {
  copy(from, to, overwrite)
  remove(from)
}

function size(path: string): number {
  if (isFile(path)) {
    return readFile(path).length
  }
  return descendants(path).reduce((total, each) => total + (node(each)?.data?.length ?? 0), 0)
}

/** A copy made in the app's realm, so `instanceof Uint8Array` and `.buffer` behave in app code. */
function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copied = new Uint8Array(bytes.length)
  copied.set(bytes)
  return copied
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const joined = new Uint8Array(a.length + b.length)
  joined.set(a)
  joined.set(b, a.length)
  return joined
}

// ---------------------------------------------------------------------------------------------------------------
// Encodings and digests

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

function toBytes(content: string | Uint8Array | ArrayBuffer, encoding?: string): Uint8Array {
  if (typeof content === 'string') {
    return encoding === 'base64' ? fromBase64(content) : new TextEncoder().encode(content)
  }
  return content instanceof Uint8Array ? content : new Uint8Array(content)
}

/** MD5, which `crypto.subtle` does not offer and file info reports. */
export function md5(bytes: Uint8Array): string {
  const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
  const constants = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0)
  const length = bytes.length
  const padded = new Uint8Array(((length + 8) >>> 6) * 64 + 64)
  padded.set(bytes)
  padded[length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, (length * 8) >>> 0, true)
  view.setUint32(padded.length - 4, Math.floor((length * 8) / 2 ** 32), true)
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476]
  for (let offset = 0; offset < padded.length; offset += 64) {
    let [a, b, c, d] = [a0, b0, c0, d0]
    for (let i = 0; i < 64; i++) {
      const round = i >> 4
      const f = round === 0 ? (b & c) | (~b & d) : round === 1 ? (d & b) | (~d & c) : round === 2 ? b ^ c ^ d : c ^ (b | ~d)
      const g = round === 0 ? i : round === 1 ? (5 * i + 1) % 16 : round === 2 ? (3 * i + 5) % 16 : (7 * i) % 16
      const sum = (a + f + constants[i] + view.getUint32(offset + g * 4, true)) | 0
      const shift = shifts[round * 4 + (i % 4)]
      ;[a, d, c] = [d, c, b]
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0
    }
    a0 = (a0 + a) | 0
    b0 = (b0 + b) | 0
    c0 = (c0 + c) | 0
    d0 = (d0 + d) | 0
  }
  return [a0, b0, c0, d0]
    .map((word) => Array.from({ length: 4 }, (_, i) => ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')).join(''))
    .join('')
}

const MIME_TYPES: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', html: 'text/html', css: 'text/css', csv: 'text/csv', json: 'application/json',
  js: 'text/javascript', xml: 'application/xml', pdf: 'application/pdf', zip: 'application/zip', png: 'image/png',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', svg: 'image/svg+xml',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', mp4: 'video/mp4', mov: 'video/quicktime',
}

function mimeType(path: string): string {
  const extension = nameOf(path).split('.').pop()?.toLowerCase() ?? ''
  return MIME_TYPES[extension] ?? 'application/octet-stream'
}

// ---------------------------------------------------------------------------------------------------------------
// Network

type Emit = (eventName: string, payload: unknown) => void

/** Where a download lands: into a directory under the server's file name, or at the file given. */
function downloadTarget(destination: string, response: Response, url: string, intoDirectory: boolean): string {
  if (!intoDirectory) {
    return destination
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const fromHeader = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1]
  let name = fromHeader ?? ''
  if (name === '') {
    try {
      name = nameOf(new URL(url).pathname)
    } catch {
      name = ''
    }
  }
  return `${destination}/${decodeURIComponent(name || 'download')}`
}

/** Reads a response's body, reporting progress as it arrives. */
async function readBody(response: Response, onProgress: (written: number, total: number) => void): Promise<Uint8Array> {
  const total = Number(response.headers.get('content-length') ?? 0)
  if (response.body === null) {
    return new Uint8Array(await response.arrayBuffer())
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let written = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    chunks.push(value)
    written += value.length
    onProgress(written, total || written)
  }
  const bytes = new Uint8Array(written)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

function headersOf(response: Response): Record<string, string> {
  return Object.fromEntries(response.headers.entries())
}

function isDirectoryTarget(target: { uri: string } | string): boolean {
  const uri = typeof target === 'string' ? target : target.uri
  return target instanceof FileSystemDirectory || uri.endsWith('/') || isDirectory(toPath(uri))
}

/** `fetch`, which needs the server to allow this origin (CORS), as a browser does and a phone does not. */
async function download(
  url: string,
  to: { uri: string } | string,
  options: { headers?: Record<string, string>; idempotent?: boolean; signal?: AbortSignal },
  onProgress: (written: number, total: number) => void,
): Promise<{ path: string; response: Response }> {
  await store().ready
  const destination = toPath(typeof to === 'string' ? to : to.uri)
  const response = await fetch(url, { headers: options.headers, signal: options.signal })
  if (!response.ok) {
    throw new Error(`Unable to download '${url}': the server responded ${response.status}`)
  }
  const path = downloadTarget(destination, response, url, isDirectoryTarget(to))
  if (exists(path) && !options.idempotent) {
    throw new Error(`Unable to download '${url}': '${toUri(path, false)}' already exists`)
  }
  writeFile(path, await readBody(response, onProgress))
  return { path, response }
}

type UploadOptions = {
  httpMethod?: string
  uploadType?: number
  headers?: Record<string, string>
  fieldName?: string
  mimeType?: string
  parameters?: Record<string, string>
}

async function upload(url: string, path: string, options: UploadOptions, signal?: AbortSignal) {
  await store().ready
  const bytes = own(readFile(path))
  let body: BodyInit
  const headers = { ...options.headers }
  if (options.uploadType === 1) {
    const form = new FormData()
    for (const [key, value] of Object.entries(options.parameters ?? {})) {
      form.append(key, value)
    }
    form.append(options.fieldName ?? 'file', new Blob([bytes], { type: options.mimeType ?? mimeType(path) }), nameOf(path))
    body = form
  } else {
    body = new Blob([bytes], { type: options.mimeType ?? mimeType(path) })
  }
  const response = await fetch(url, { method: options.httpMethod ?? 'POST', headers, body, signal })
  return { body: await response.text(), status: response.status, headers: headersOf(response), bytes: bytes.length }
}

// ---------------------------------------------------------------------------------------------------------------
// The native classes `File` and `Directory` extend

type Uriish = string | { uri: string }

function uriOf(value: Uriish): string {
  return typeof value === 'string' ? value : value.uri
}

function checkScheme(uri: string): void {
  if (!/^(file|asset|content):/.test(uri) && !uri.startsWith('/')) {
    throw new Error(`'${uri}' is not a file URI`)
  }
}

/** Where a copy or move lands: inside a directory under the same name, or at the path given. */
function destinationOf(path: string, destination: Uriish): string {
  const target = toPath(uriOf(destination))
  return isDirectoryTarget(destination) && isDirectory(target) ? `${target}/${nameOf(path)}` : target
}

class FileSystemFile {
  uri: string

  constructor(uri: Uriish) {
    this.uri = toUri(toPath(uriOf(uri)), false)
  }

  private get path(): string {
    return toPath(this.uri)
  }

  validatePath(): void {
    checkScheme(this.uri)
    if (node(this.path)?.kind === 'directory' || isSystemDirectory(this.path)) {
      throw new Error(`'${this.uri}' is a directory`)
    }
  }

  get exists(): boolean {
    return isFile(this.path)
  }

  get size(): number {
    return isFile(this.path) ? readFile(this.path).length : 0
  }

  get md5(): string | null {
    return isFile(this.path) ? md5(readFile(this.path)) : null
  }

  get modificationTime(): number | null {
    return node(this.path)?.modified ?? null
  }

  get lastModified(): number | null {
    return this.modificationTime
  }

  get creationTime(): number | null {
    return node(this.path)?.created ?? null
  }

  get type(): string {
    return mimeType(this.path)
  }

  get contentUri(): string {
    return getState().device.platform === 'android' ? `content://${packageName()}.FileSystemFileProvider/root${this.path}` : ''
  }

  textSync(): string {
    return new TextDecoder().decode(readFile(this.path))
  }

  async text(): Promise<string> {
    await store().ready
    return this.textSync()
  }

  base64Sync(): string {
    return toBase64(readFile(this.path))
  }

  async base64(): Promise<string> {
    await store().ready
    return this.base64Sync()
  }

  bytesSync(): Uint8Array<ArrayBuffer> {
    return own(readFile(this.path))
  }

  async bytes(): Promise<Uint8Array<ArrayBuffer>> {
    await store().ready
    return this.bytesSync()
  }

  /** Writes at once; the promise is for callers of the async form. */
  write(content: string | Uint8Array | ArrayBuffer, options: { encoding?: string; append?: boolean } = {}): Promise<void> & void {
    this.writeSync(content, options)
    return Promise.resolve() as Promise<void> & void
  }

  writeSync(content: string | Uint8Array | ArrayBuffer, options: { encoding?: string; append?: boolean } = {}): void {
    writeFile(this.path, toBytes(content, options.encoding), options.append)
  }

  delete(): void {
    if (!isFile(this.path)) {
      throw new Error(`Unable to delete '${this.uri}': the file does not exist`)
    }
    remove(this.path)
  }

  create(options: { intermediates?: boolean; overwrite?: boolean } = {}): void {
    if (exists(this.path) && !options.overwrite) {
      throw new Error(`Unable to create '${this.uri}': it already exists`)
    }
    requireParent(this.path, options.intermediates)
    writeFile(this.path, new Uint8Array())
  }

  info(options: { md5?: boolean } = {}) {
    const file = node(this.path)
    if (file?.kind !== 'file') {
      return { exists: false, uri: this.uri }
    }
    return {
      exists: true,
      uri: this.uri,
      size: file.data?.length ?? 0,
      modificationTime: file.modified,
      creationTime: file.created,
      ...(options.md5 ? { md5: md5(file.data ?? new Uint8Array()) } : {}),
    }
  }

  async digest(algorithm: 'MD5' | 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'): Promise<string> {
    await store().ready
    const bytes = own(readFile(this.path))
    if (algorithm === 'MD5') {
      return md5(bytes)
    }
    const digest = new Uint8Array(await crypto.subtle.digest(algorithm, bytes))
    return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
  }

  copySync(destination: Uriish, options: { overwrite?: boolean } = {}): void {
    copy(this.path, destinationOf(this.path, destination), options.overwrite ?? false)
  }

  async copy(destination: Uriish, options: { overwrite?: boolean } = {}): Promise<void> {
    await store().ready
    this.copySync(destination, options)
  }

  /** As on the device, the file then refers to where it moved. */
  moveSync(destination: Uriish, options: { overwrite?: boolean } = {}): void {
    const target = destinationOf(this.path, destination)
    move(this.path, target, options.overwrite ?? false)
    this.uri = toUri(target, false)
  }

  async move(destination: Uriish, options: { overwrite?: boolean } = {}): Promise<void> {
    await store().ready
    this.moveSync(destination, options)
  }

  rename(newName: string): void {
    const target = `${parentOf(this.path)}/${newName}`
    move(this.path, target, false)
    this.uri = toUri(target, false)
  }

  open(mode = 'rw') {
    return new FileHandle(this.path, mode)
  }

  async canPreview(): Promise<boolean> {
    return false
  }

  async preview(): Promise<void> {
    throw new Error('Quick Look previews are not simulated')
  }
}

/** A cursor over a file, for `File.open()` and the readable and writable streams. */
class FileHandle {
  offset: number | null = 0
  private path: string | null
  private mode: string

  constructor(path: string, mode: string) {
    this.path = path
    this.mode = mode
    if (!isFile(path)) {
      if (mode === 'r') {
        readFile(path)
      }
      writeFile(path, new Uint8Array())
    } else if (mode === 'wt') {
      writeFile(path, new Uint8Array())
    }
  }

  get size(): number | null {
    return this.path === null ? null : readFile(this.path).length
  }

  close(): void {
    this.path = null
    this.offset = null
  }

  readBytesSync(length: number): Uint8Array<ArrayBuffer> {
    if (this.path === null || this.offset === null) {
      throw new Error('The file handle is closed')
    }
    const bytes = readFile(this.path).subarray(this.offset, this.offset + length)
    this.offset += bytes.length
    return own(bytes)
  }

  async readBytes(length: number): Promise<Uint8Array<ArrayBuffer>> {
    return this.readBytesSync(length)
  }

  writeBytesSync(bytes: Uint8Array): void {
    if (this.path === null || this.offset === null) {
      throw new Error('The file handle is closed')
    }
    const current = readFile(this.path)
    const start = this.mode === 'wa' ? current.length : this.offset
    const next = new Uint8Array(Math.max(current.length, start + bytes.length))
    next.set(current)
    next.set(bytes, start)
    writeFile(this.path, next)
    this.offset = start + bytes.length
  }

  async writeBytes(bytes: Uint8Array): Promise<void> {
    this.writeBytesSync(bytes)
  }
}

class FileSystemDirectory {
  uri: string

  constructor(uri: Uriish) {
    this.uri = toUri(toPath(uriOf(uri)), true)
  }

  private get path(): string {
    return toPath(this.uri)
  }

  validatePath(): void {
    checkScheme(this.uri)
    if (isFile(this.path)) {
      throw new Error(`'${this.uri}' is a file`)
    }
  }

  get exists(): boolean {
    return isDirectory(this.path)
  }

  get size(): number | null {
    return isDirectory(this.path) ? size(this.path) : null
  }

  delete(): void {
    if (!isDirectory(this.path)) {
      throw new Error(`Unable to delete '${this.uri}': the directory does not exist`)
    }
    remove(this.path)
  }

  create(options: { intermediates?: boolean; overwrite?: boolean; idempotent?: boolean } = {}): void {
    if (exists(this.path)) {
      if (options.idempotent && isDirectory(this.path)) {
        return
      }
      if (!options.overwrite) {
        throw new Error(`Unable to create '${this.uri}': it already exists`)
      }
      remove(this.path)
    }
    makeDirectory(this.path, options.intermediates ?? false)
  }

  createFile(name: string, _mimeType: string | null): { uri: string } {
    const path = `${this.path}/${name}`
    if (exists(path)) {
      throw new Error(`Unable to create '${toUri(path, false)}': it already exists`)
    }
    writeFile(path, new Uint8Array())
    return { uri: toUri(path, false) }
  }

  createDirectory(name: string): { uri: string } {
    const path = `${this.path}/${name}`
    if (exists(path)) {
      throw new Error(`Unable to create '${toUri(path, true)}': it already exists`)
    }
    makeDirectory(path, false)
    return { uri: toUri(path, true) }
  }

  listAsRecords(): { isDirectory: boolean; uri: string }[] {
    if (!isDirectory(this.path)) {
      throw new Error(`Unable to list '${this.uri}': the directory does not exist`)
    }
    return children(this.path).map((path) => ({ isDirectory: isDirectory(path), uri: toUri(path, isDirectory(path)) }))
  }

  list(): { uri: string }[] {
    return this.listAsRecords().map(({ isDirectory: directory, uri }) =>
      directory ? new FileSystemDirectory(uri) : new FileSystemFile(uri),
    )
  }

  info() {
    if (!isDirectory(this.path)) {
      return { exists: false, uri: this.uri }
    }
    const directory = node(this.path)
    return {
      exists: true,
      uri: this.uri,
      size: size(this.path),
      modificationTime: directory?.modified,
      creationTime: directory?.created,
      files: children(this.path).map(nameOf),
    }
  }

  copySync(destination: Uriish, options: { overwrite?: boolean } = {}): void {
    copy(this.path, destinationOf(this.path, destination), options.overwrite ?? false)
  }

  async copy(destination: Uriish, options: { overwrite?: boolean } = {}): Promise<void> {
    await store().ready
    this.copySync(destination, options)
  }

  moveSync(destination: Uriish, options: { overwrite?: boolean } = {}): void {
    const target = destinationOf(this.path, destination)
    move(this.path, target, options.overwrite ?? false)
    this.uri = toUri(target, true)
  }

  async move(destination: Uriish, options: { overwrite?: boolean } = {}): Promise<void> {
    await store().ready
    this.moveSync(destination, options)
  }

  rename(newName: string): void {
    const target = `${parentOf(this.path)}/${newName}`
    move(this.path, target, false)
    this.uri = toUri(target, true)
  }
}

type Listener = (payload: any) => void

/** What the native network tasks share: their own `progress` listeners. */
class TaskEvents {
  private listeners = new Set<Listener>()

  addListener(_eventName: string, listener: Listener) {
    this.listeners.add(listener)
    return { remove: () => this.listeners.delete(listener) }
  }

  removeAllListeners(): void {
    this.listeners.clear()
  }

  protected emit(payload: unknown): void {
    this.listeners.forEach((listener) => listener(payload))
  }

  release(): void {
    this.listeners.clear()
  }
}

class FileSystemUploadTask extends TaskEvents {
  private controller: AbortController | null = null

  async start(url: string, file: { uri: string }, options: UploadOptions) {
    this.controller = new AbortController()
    const { bytes, ...result } = await upload(url, toPath(file.uri), options, this.controller.signal)
    this.emit({ bytesSent: bytes, totalBytes: bytes })
    return result
  }

  cancel(): void {
    this.controller?.abort()
  }
}

/** A download that can pause and resume. Resuming starts the transfer again. */
class FileSystemDownloadTask extends TaskEvents {
  private controller: AbortController | null = null
  private paused = false

  async start(url: string, to: Uriish, options: { headers?: Record<string, string> } = {}): Promise<string | null> {
    return this.run(url, to, options)
  }

  pause(): { resumeData: string } {
    this.paused = true
    this.controller?.abort()
    return { resumeData: 'web-sim' }
  }

  async resume(url: string, to: Uriish, _resumeData: string, options: { headers?: Record<string, string> } = {}): Promise<string | null> {
    return this.run(url, to, options)
  }

  async acknowledgeBackgroundCompletionAsync(): Promise<void> {}

  cancel(): void {
    this.paused = false
    this.controller?.abort()
  }

  private async run(url: string, to: Uriish, options: { headers?: Record<string, string> }): Promise<string | null> {
    this.paused = false
    this.controller = new AbortController()
    try {
      const { path } = await download(url, to, { headers: options.headers, idempotent: true, signal: this.controller.signal }, (written, total) =>
        this.emit({ bytesWritten: written, totalBytes: total }),
      )
      return toUri(path, false)
    } catch (error) {
      if (this.paused) {
        return null
      }
      throw error
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The module

/** Picks files with the browser's file chooser and copies them into the app's cache, as the document picker does. */
async function pickFiles(multiple: boolean, mimeTypes?: string | string[]): Promise<{ uri: string }[]> {
  const input = document.createElement('input')
  input.type = 'file'
  input.multiple = multiple
  if (mimeTypes) {
    input.accept = (Array.isArray(mimeTypes) ? mimeTypes : [mimeTypes]).join(',')
  }
  const files = await new Promise<File[]>((resolve) => {
    input.addEventListener('change', () => resolve([...(input.files ?? [])]))
    input.addEventListener('cancel', () => resolve([]))
    input.click()
  })
  if (files.length === 0) {
    throw new Error('The user canceled the file picker')
  }
  await store().ready
  const folder = `${roots().cache}/DocumentPicker`
  makeDirectory(folder, true)
  const picked = []
  for (const file of files) {
    const path = `${folder}/${file.name}`
    writeFile(path, new Uint8Array(await file.arrayBuffer()))
    picked.push({ uri: toUri(path, false) })
  }
  return picked
}

class ExpoFileSystemModule extends NativeModule<{ downloadProgress: (event: unknown) => void }> {
  FileSystemFile = FileSystemFile
  FileSystemDirectory = FileSystemDirectory
  FileSystemUploadTask = FileSystemUploadTask
  FileSystemDownloadTask = FileSystemDownloadTask
  appleSharedContainers = {}
  private downloads = new Map<string, AbortController>()

  get documentDirectory(): string {
    return toUri(roots().document, true)
  }

  get cacheDirectory(): string {
    return toUri(roots().cache, true)
  }

  get bundleDirectory(): string {
    return getState().device.platform === 'android' ? 'asset:///' : toUri(roots().bundle, true)
  }

  get totalDiskSpace(): number {
    return hardware().totalStorage
  }

  get availableDiskSpace(): number {
    return Math.round(hardware().totalStorage * 0.41)
  }

  info(uri: string): { exists: boolean; isDirectory: boolean | null } {
    const path = toPath(uri)
    return { exists: exists(path), isDirectory: exists(path) ? isDirectory(path) : null }
  }

  async downloadFileAsync(url: string, to: Uriish, options: { headers?: Record<string, string>; idempotent?: boolean } = {}, uuid?: string): Promise<string> {
    const controller = new AbortController()
    if (uuid !== undefined) {
      this.downloads.set(uuid, controller)
    }
    try {
      const { path } = await download(url, to, { ...options, signal: controller.signal }, (bytesWritten, totalBytes) => {
        if (uuid !== undefined) {
          ;(this.emit as Emit)('downloadProgress', { uuid, data: { bytesWritten, totalBytes } })
        }
      })
      return toUri(path, false)
    } finally {
      if (uuid !== undefined) {
        this.downloads.delete(uuid)
      }
    }
  }

  async cancelDownloadAsync(uuid: string): Promise<void> {
    this.downloads.get(uuid)?.abort()
  }

  async pickFileAsync(options: { multipleFiles?: boolean; mimeTypes?: string | string[] } = {}) {
    const picked = await pickFiles(options.multipleFiles ?? false, options.mimeTypes)
    return options.multipleFiles ? picked : picked[0]
  }

  async pickDirectoryAsync(): Promise<{ uri: string }> {
    throw new Error('Picking a directory is not simulated')
  }

  async canPreview(): Promise<boolean> {
    return false
  }

  async preview(): Promise<void> {
    throw new Error('Quick Look previews are not simulated')
  }

  /** For the legacy API's module, which shares these files. */
  __webSim = {
    ready: () => store().ready,
    roots,
    toPath,
    toUri,
    exists,
    isFile,
    isDirectory,
    node,
    children,
    readFile,
    writeFile,
    makeDirectory,
    remove,
    copy,
    move,
    size,
    md5,
    toBase64,
    fromBase64,
    mimeType,
    download,
    upload,
  }
}

export type WebSimFileSystem = ExpoFileSystemModule['__webSim']

export default registerWebModule(ExpoFileSystemModule, 'FileSystem')
