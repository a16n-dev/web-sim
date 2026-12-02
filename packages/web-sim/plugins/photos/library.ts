import { type CapturedPhoto, downscaleImage, getHost, type Platform } from 'web-sim/runtime'
import { loadImage } from '../../src/runtime/draw.ts'
import { drawSample, type SceneKind } from './samples.ts'
import type { PhotosState, StoredAlbum, StoredPhoto } from './state.ts'

/**
 * The photo library, as the panel, the photo picker and the media library see it: the photos in the plugin's state
 * with each platform's asset ids, file names and albums. Added photos' images are kept in IndexedDB, per app.
 */

export type LibraryPhoto = {
  /** The asset id: an iOS local identifier, or an Android MediaStore id. */
  id: string
  n: number
  filename: string
  width: number
  height: number
  /** Milliseconds since the epoch. */
  creationTime: number
  favorite: boolean
  location: { latitude: number; longitude: number } | null
  source: StoredPhoto['source']
}

export type LibraryAlbum = {
  id: string
  title: string
  type: 'album' | 'smartAlbum'
  assetIds: string[]
  /** The user's album this is, which can be changed; undefined for one made from the photos. */
  n?: number
}

/** A handle on the state: the plugin's, from the panel or an override. */
export type PhotosHandle = { get(): PhotosState; set(patch: Partial<PhotosState>): void }

/** iOS asset ids are UUID local identifiers; Android's are MediaStore row ids. */
export function assetId(n: number, platform: Platform): string {
  if (platform === 'android') {
    return String(1000000010 + n)
  }
  const hex = (n + 1).toString(16).toUpperCase().padStart(4, '0')
  return `5A1B${hex}-0C3D-4E5F-8A9B-${hex}C0FFEE${hex.slice(0, 2)}/L0/001`
}

function albumId(n: number, platform: Platform): string {
  return platform === 'android' ? String(-1000000000 - n) : `A1E0C0DE-0000-4000-8000-${String(n).padStart(12, '0')}/L0/040`
}

/** The last whole hour, less one: the newest sample was taken then, so every sample is in the past. */
function lastHour(): number {
  return Math.floor(Date.now() / 3_600_000) * 3_600_000 - 3_600_000
}

/** A Pixel camera's file name: `PXL_20261202_143012345.jpg`. */
function pixelFilename(time: number): string {
  const date = new Date(time)
  const pad = (value: number, length = 2) => String(value).padStart(length, '0')
  return `PXL_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}${pad(date.getMilliseconds(), 3)}.jpg`
}

/** The photos in the library, newest first. */
export function libraryPhotos(state: PhotosState, platform: Platform): LibraryPhoto[] {
  const newest = lastHour()
  return state.photos
    .map((photo): LibraryPhoto => {
      const creationTime = photo.time ?? newest - photo.ago
      const filename =
        photo.source.kind === 'added'
          ? photo.source.filename
          : platform === 'ios'
            ? `IMG_${String(4000 + 18 - photo.n).padStart(4, '0')}.JPG`
            : pixelFilename(creationTime)
      return {
        id: assetId(photo.n, platform),
        n: photo.n,
        filename,
        width: photo.width,
        height: photo.height,
        creationTime,
        favorite: photo.favorite,
        location: photo.location,
        source: photo.source,
      }
    })
    .sort((a, b) => b.creationTime - a.creationTime)
}

export function libraryPhoto(state: PhotosState, platform: Platform, id: string): LibraryPhoto | null {
  return libraryPhotos(state, platform).find((photo) => photo.id === id) ?? null
}

/**
 * The library's albums. iOS has its smart albums (Recents, Favorites); Android has its folders: Camera for the
 * photos taken, Pictures for the ones apps saved. Then the user's albums.
 */
export function libraryAlbums(state: PhotosState, platform: Platform): LibraryAlbum[] {
  const photos = libraryPhotos(state, platform)
  const ids = (filter: (photo: LibraryPhoto) => boolean) => photos.filter(filter).map((photo) => photo.id)
  const builtIn: LibraryAlbum[] =
    platform === 'ios'
      ? [
          { id: albumId(1, platform), title: 'Recents', type: 'smartAlbum', assetIds: ids(() => true) },
          { id: albumId(2, platform), title: 'Favorites', type: 'smartAlbum', assetIds: ids((photo) => photo.favorite) },
        ]
      : [
          { id: '-1739773001', title: 'Camera', type: 'album', assetIds: ids((photo) => photo.source.kind === 'sample' || photo.source.by === 'panel') },
          { id: '-1617409521', title: 'Pictures', type: 'album', assetIds: ids((photo) => photo.source.kind === 'added' && photo.source.by === 'app') },
        ].filter((album) => album.assetIds.length > 0) as LibraryAlbum[]
  const order = new Map(photos.map((photo, index) => [photo.n, index]))
  const own = state.albums.map(
    (album): LibraryAlbum => ({
      id: albumId(album.n, platform),
      title: album.title,
      type: 'album',
      n: album.n,
      assetIds: album.photos
        .filter((n) => order.has(n))
        .sort((a, b) => order.get(a)! - order.get(b)!)
        .map((n) => assetId(n, platform)),
    }),
  )
  return [...builtIn, ...own]
}

/** The numbers of the photos with these asset ids. */
export function photoNumbers(state: PhotosState, platform: Platform, ids: string[]): number[] {
  const byId = new Map(state.photos.map((photo) => [assetId(photo.n, platform), photo.n]))
  return ids.map((id) => byId.get(id)).filter((n) => n !== undefined)
}

export function albumNumber(state: PhotosState, platform: Platform, id: string): number | undefined {
  return state.albums.find((album) => albumId(album.n, platform) === id)?.n
}

// ---------------------------------------------------------------------------------------------------------------
// Changes

/**
 * Adds an image to the library, re-encoded no larger than 1280px, its image kept in IndexedDB. `album` is the number
 * of a user album to add it to.
 */
export async function addPhoto(handle: PhotosHandle, uri: string, options: { by: 'app' | 'panel'; filename?: string; album?: number }): Promise<StoredPhoto> {
  const full = await downscaleImage(uri, 1280, 0.85)
  const thumb = await downscaleImage(full.uri, 240, 0.8)
  // The number is taken first, so photos added at once each get their own.
  const n = handle.get().next
  handle.set({ next: n + 1 })
  await putImage(n, { full: full.uri, thumb: thumb.uri, added: Date.now() })
  const state = handle.get()
  const number = state.photos.filter((photo) => photo.source.kind === 'added').length
  const photo: StoredPhoto = {
    n,
    width: full.width,
    height: full.height,
    time: Date.now(),
    ago: 0,
    favorite: false,
    location: null,
    source: { kind: 'added', by: options.by, filename: options.filename ?? `IMG_${5000 + number}.JPG` },
  }
  handle.set({
    photos: [photo, ...state.photos],
    albums: options.album === undefined ? state.albums : state.albums.map((album) => (album.n === options.album ? { ...album, photos: [...album.photos, n] } : album)),
  })
  return photo
}

export function deletePhotos(handle: PhotosHandle, ns: number[]): void {
  const state = handle.get()
  const gone = new Set(ns)
  handle.set({
    photos: state.photos.filter((photo) => !gone.has(photo.n)),
    albums: state.albums.map((album) => ({ ...album, photos: album.photos.filter((n) => !gone.has(n)) })),
  })
}

export function setFavorite(handle: PhotosHandle, n: number, favorite: boolean): void {
  handle.set({ photos: handle.get().photos.map((photo) => (photo.n === n ? { ...photo, favorite } : photo)) })
}

export function createAlbum(handle: PhotosHandle, title: string, photos: number[]): StoredAlbum {
  const state = handle.get()
  const album: StoredAlbum = { n: state.next, title, photos }
  handle.set({ albums: [...state.albums, album], next: state.next + 1 })
  return album
}

export function deleteAlbums(handle: PhotosHandle, ns: number[]): void {
  handle.set({ albums: handle.get().albums.filter((album) => !ns.includes(album.n)) })
}

export function editAlbum(handle: PhotosHandle, n: number, change: { add?: number[]; remove?: number[] }): void {
  handle.set({
    albums: handle.get().albums.map((album) => {
      if (album.n !== n) {
        return album
      }
      const photos = album.photos.filter((photo) => !change.remove?.includes(photo))
      return { ...album, photos: [...photos, ...(change.add ?? []).filter((photo) => !photos.includes(photo))] }
    }),
  })
}

// ---------------------------------------------------------------------------------------------------------------
// Images

/**
 * A library photo as a JPEG data URL, at its full size or scaled to fit `maxSize`. Samples are drawn again each
 * time, the same way from their seed.
 */
export async function photoDataUrl(photo: LibraryPhoto, options: { maxSize?: number; quality?: number } = {}): Promise<CapturedPhoto> {
  const scale = Math.min(1, (options.maxSize ?? Infinity) / Math.max(photo.width, photo.height))
  const width = Math.round(photo.width * scale)
  const height = Math.round(photo.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  if (photo.source.kind === 'added') {
    const stored = await getImage(photo.n)
    if (stored === null) {
      return { uri: blank(width, height), width, height }
    }
    if (scale === 1) {
      return { uri: stored.full, width, height }
    }
    canvas.getContext('2d')!.drawImage(await loadImage(stored.full), 0, 0, width, height)
    return { uri: canvas.toDataURL('image/jpeg', options.quality ?? 0.8), width, height }
  }
  drawSample(canvas.getContext('2d')!, photo.source.scene, photo.source.seed, width, height)
  return { uri: canvas.toDataURL('image/jpeg', Math.min(options.quality ?? 0.9, 0.92)), width, height }
}

/** A small square-ish image of a photo, for grids. */
export async function photoThumbnail(photo: { n: number; width: number; height: number; source: StoredPhoto['source'] }, size = 220): Promise<string> {
  if (photo.source.kind === 'added') {
    return (await getImage(photo.n))?.thumb ?? blank(1, 1)
  }
  return sampleThumbnail(photo.source.scene, photo.source.seed, photo.width, photo.height, size)
}

export function sampleThumbnail(scene: SceneKind, seed: number, width: number, height: number, size = 220): string {
  const scale = size / Math.min(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  drawSample(canvas.getContext('2d')!, scene, seed, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}

function blank(width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#888'
  ctx.fillRect(0, 0, width, height)
  return canvas.toDataURL('image/jpeg', 0.5)
}

type StoredImage = { full: string; thumb: string; added: number }

const DATABASE = 'web-sim-photos'
const STORE = 'images'

function key(n: number): string {
  return `${getHost().app.slug}/${n}`
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

async function putImage(n: number, image: StoredImage): Promise<void> {
  await transact('readwrite', (store) => store.put(image, key(n)))
}

async function getImage(n: number): Promise<StoredImage | null> {
  try {
    return ((await transact('readonly', (store) => store.get(key(n)))) as StoredImage | undefined) ?? null
  } catch {
    return null
  }
}

/**
 * Deletes this app's stored images that no photo in the library has any longer: removed, or gone with a reset.
 * Images added in the last minute are kept, in case their photo is on its way into the state.
 */
export async function pruneImages(live: () => Set<number>): Promise<void> {
  const prefix = `${getHost().app.slug}/`
  const keys = (await transact('readonly', (store) => store.getAllKeys())).map(String).filter((stored) => stored.startsWith(prefix))
  const keep = live()
  for (const stored of keys) {
    const n = Number(stored.slice(prefix.length))
    if (keep.has(n)) {
      continue
    }
    const image = await getImage(n)
    if (image !== null && Date.now() - image.added > 60_000) {
      await transact('readwrite', (store) => store.delete(stored))
    }
  }
}
