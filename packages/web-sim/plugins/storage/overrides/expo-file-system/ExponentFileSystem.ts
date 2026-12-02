import { NativeModule, registerWebModule } from 'expo'
import { getState } from 'web-sim/runtime'
// Compiled in the package's `build/legacy` folder, where this is the new API's module, also replaced by web-sim:
// both APIs see the same files.
// @ts-ignore
import ExpoFileSystem from '../ExpoFileSystem'

/** The new API's file store (`__webSim` in `ExpoFileSystem.ts`). */
const fs = () => (ExpoFileSystem as { __webSim: any }).__webSim

type Encoding = 'utf8' | 'base64'

function seconds(ms: number | undefined): number {
  return (ms ?? 0) / 1000
}

/**
 * The legacy API (`expo-file-system/legacy`) over the same files as `File` and `Directory`. Every call is async, so
 * each waits for the stored files to load.
 */
class ExponentFileSystemModule extends NativeModule<Record<string, (event: unknown) => void>> {
  private tasks = new Map<string, { controller: AbortController; paused: boolean }>()

  get documentDirectory(): string {
    return fs().toUri(fs().roots().document, true)
  }

  get cacheDirectory(): string {
    return fs().toUri(fs().roots().cache, true)
  }

  get bundleDirectory(): string {
    return getState().device.platform === 'android' ? 'asset:///' : fs().toUri(fs().roots().bundle, true)
  }

  async getInfoAsync(uri: string, options: { md5?: boolean } = {}) {
    await fs().ready()
    const path = fs().toPath(uri)
    if (!fs().exists(path)) {
      return { exists: false, isDirectory: false, uri }
    }
    const directory = fs().isDirectory(path)
    return {
      exists: true,
      uri,
      isDirectory: directory,
      size: fs().size(path),
      modificationTime: seconds(fs().node(path)?.modified),
      ...(options.md5 && !directory ? { md5: fs().md5(fs().readFile(path)) } : {}),
    }
  }

  async readAsStringAsync(uri: string, options: { encoding?: Encoding; position?: number; length?: number } = {}) {
    await fs().ready()
    let bytes: Uint8Array = fs().readFile(fs().toPath(uri))
    if (options.position !== undefined || options.length !== undefined) {
      const start = options.position ?? 0
      bytes = bytes.subarray(start, options.length === undefined ? undefined : start + options.length)
    }
    return options.encoding === 'base64' ? fs().toBase64(bytes) : new TextDecoder().decode(bytes)
  }

  async writeAsStringAsync(uri: string, contents: string, options: { encoding?: Encoding; append?: boolean } = {}) {
    await fs().ready()
    const bytes = options.encoding === 'base64' ? fs().fromBase64(contents) : new TextEncoder().encode(contents)
    fs().writeFile(fs().toPath(uri), bytes, options.append)
  }

  async deleteAsync(uri: string, options: { idempotent?: boolean } = {}) {
    await fs().ready()
    const path = fs().toPath(uri)
    if (!fs().exists(path)) {
      if (options.idempotent) {
        return
      }
      throw new Error(`File '${uri}' could not be deleted because it could not be found`)
    }
    fs().remove(path)
  }

  async moveAsync({ from, to }: { from: string; to: string }) {
    await fs().ready()
    fs().move(fs().toPath(from), fs().toPath(to), true)
  }

  async copyAsync({ from, to }: { from: string; to: string }) {
    await fs().ready()
    fs().copy(fs().toPath(from), fs().toPath(to), true)
  }

  async makeDirectoryAsync(uri: string, options: { intermediates?: boolean } = {}) {
    await fs().ready()
    const path = fs().toPath(uri)
    if (fs().exists(path)) {
      if (options.intermediates && fs().isDirectory(path)) {
        return
      }
      throw new Error(`Directory '${uri}' could not be created or already exists`)
    }
    fs().makeDirectory(path, options.intermediates ?? false)
  }

  async readDirectoryAsync(uri: string) {
    await fs().ready()
    const path = fs().toPath(uri)
    if (!fs().isDirectory(path)) {
      throw new Error(`Directory '${uri}' could not be read`)
    }
    return fs().children(path).map((child: string) => child.slice(child.lastIndexOf('/') + 1))
  }

  async getFreeDiskStorageAsync() {
    return (ExpoFileSystem as { availableDiskSpace: number }).availableDiskSpace
  }

  async getTotalDiskCapacityAsync() {
    return (ExpoFileSystem as { totalDiskSpace: number }).totalDiskSpace
  }

  async downloadAsync(url: string, fileUri: string, options: { headers?: Record<string, string>; md5?: boolean } = {}) {
    return this.downloadInto(url, fileUri, options, new AbortController())
  }

  async downloadResumableStartAsync(url: string, fileUri: string, uuid: string, options: { headers?: Record<string, string>; md5?: boolean } = {}) {
    const task = { controller: new AbortController(), paused: false }
    this.tasks.set(uuid, task)
    try {
      return await this.downloadInto(url, fileUri, options, task.controller, (written, total) =>
        this.emit('expo-file-system.downloadProgress', { uuid, data: { totalBytesWritten: written, totalBytesExpectedToWrite: total } }),
      )
    } catch (error) {
      if (task.paused) {
        return undefined
      }
      throw error
    } finally {
      this.tasks.delete(uuid)
    }
  }

  /** Pausing stops the transfer; resuming starts it again. */
  async downloadResumablePauseAsync(uuid: string) {
    const task = this.tasks.get(uuid)
    if (task !== undefined) {
      task.paused = true
      task.controller.abort()
    }
    return { resumeData: 'web-sim' }
  }

  async networkTaskCancelAsync(uuid: string) {
    this.tasks.get(uuid)?.controller.abort()
  }

  async uploadAsync(url: string, fileUri: string, options: Record<string, any> = {}) {
    const { bytes: _bytes, ...result } = await fs().upload(url, fs().toPath(fileUri), options)
    return { ...result, mimeType: result.headers['content-type'] ?? null }
  }

  async uploadTaskStartAsync(url: string, fileUri: string, uuid: string, options: Record<string, any> = {}) {
    const task = { controller: new AbortController(), paused: false }
    this.tasks.set(uuid, task)
    try {
      const { bytes, ...result } = await fs().upload(url, fs().toPath(fileUri), options, task.controller.signal)
      this.emit('expo-file-system.uploadProgress', { uuid, data: { totalBytesSent: bytes, totalBytesExpectedToSend: bytes } })
      return { ...result, mimeType: result.headers['content-type'] ?? null }
    } finally {
      this.tasks.delete(uuid)
    }
  }

  async getContentUriAsync(uri: string) {
    const File = (ExpoFileSystem as { FileSystemFile: new (uri: string) => { contentUri: string } }).FileSystemFile
    return new File(uri).contentUri
  }

  private async downloadInto(
    url: string,
    fileUri: string,
    options: { headers?: Record<string, string>; md5?: boolean },
    controller: AbortController,
    onProgress: (written: number, total: number) => void = () => undefined,
  ) {
    const { path, response } = await fs().download(url, fileUri, { headers: options.headers, idempotent: true, signal: controller.signal }, onProgress)
    const headers = Object.fromEntries((response as Response).headers.entries())
    return {
      uri: fs().toUri(path, false),
      status: (response as Response).status,
      headers,
      mimeType: headers['content-type'] ?? null,
      ...(options.md5 ? { md5: fs().md5(fs().readFile(path)) } : {}),
    }
  }
}

export default registerWebModule(ExponentFileSystemModule, 'ExponentFileSystem')
