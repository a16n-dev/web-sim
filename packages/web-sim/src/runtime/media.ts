import type { Orientation, Platform } from '../devices/types.ts'

/**
 * The simulated phone's photos and camera. Everything is drawn here, on a canvas, from a seed: no image files, no
 * network. The photo library is the same for the photo picker, the media library and anything else that lists it,
 * so an asset id from one is found in the others.
 */

export type CameraFacing = 'front' | 'back'

export type SceneKind = 'mountains' | 'beach' | 'city' | 'forest' | 'dunes' | 'aurora' | 'salad' | 'coffee' | 'bokeh' | 'lake'

export type LibraryPhoto = {
  /** The asset id: an iOS local identifier, or an Android MediaStore id. */
  id: string
  filename: string
  width: number
  height: number
  /** Milliseconds since the epoch. */
  creationTime: number
  favorite: boolean
  location: { latitude: number; longitude: number } | null
  /** A drawn sample, or a photo the app saved to the library. */
  source: { kind: 'sample'; scene: SceneKind; seed: number } | { kind: 'saved'; uri: string }
}

export type CapturedPhoto = { uri: string; width: number; height: number }

type SampleSpec = { scene: SceneKind; seed: number; portrait: boolean; daysAgo: number; favorite?: boolean; place?: number }

const PLACES = [
  { latitude: 37.8199, longitude: -122.4783 },
  { latitude: 36.2704, longitude: -121.8081 },
  { latitude: 37.7456, longitude: -119.5936 },
  { latitude: 37.7749, longitude: -122.4194 },
]

const SAMPLES: SampleSpec[] = [
  { scene: 'mountains', seed: 11, portrait: false, daysAgo: 0, place: 2 },
  { scene: 'coffee', seed: 4, portrait: true, daysAgo: 0 },
  { scene: 'beach', seed: 7, portrait: true, daysAgo: 1, favorite: true, place: 1 },
  { scene: 'city', seed: 3, portrait: true, daysAgo: 2, place: 3 },
  { scene: 'salad', seed: 9, portrait: false, daysAgo: 3 },
  { scene: 'forest', seed: 5, portrait: true, daysAgo: 4, place: 2 },
  { scene: 'aurora', seed: 2, portrait: false, daysAgo: 6, favorite: true },
  { scene: 'lake', seed: 8, portrait: false, daysAgo: 8, place: 2 },
  { scene: 'dunes', seed: 6, portrait: true, daysAgo: 11 },
  { scene: 'bokeh', seed: 12, portrait: true, daysAgo: 13 },
  { scene: 'mountains', seed: 21, portrait: true, daysAgo: 16, place: 2 },
  { scene: 'beach', seed: 17, portrait: false, daysAgo: 19, place: 0 },
  { scene: 'coffee', seed: 14, portrait: false, daysAgo: 23 },
  { scene: 'city', seed: 13, portrait: false, daysAgo: 27, favorite: true, place: 3 },
  { scene: 'forest', seed: 15, portrait: false, daysAgo: 31 },
  { scene: 'salad', seed: 19, portrait: true, daysAgo: 36 },
  { scene: 'lake', seed: 18, portrait: true, daysAgo: 42 },
  { scene: 'aurora', seed: 22, portrait: true, daysAgo: 50 },
]

const SAVED_KEY = 'web-sim:expo-media-library:saved'
const DELETED_KEY = 'web-sim:expo-media-library:deleted'
const FAVORITES_KEY = 'web-sim:expo-media-library:favorites'

/** iOS asset ids are UUID local identifiers; Android's are MediaStore row ids. */
function assetId(index: number, platform: Platform): string {
  if (platform === 'android') {
    return String(1000000010 + index)
  }
  const hex = (index + 1).toString(16).toUpperCase().padStart(4, '0')
  return `5A1B${hex}-0C3D-4E5F-8A9B-${hex}C0FFEE${hex.slice(0, 2)}/L0/001`
}

/** The last whole hour, less one: the newest sample was taken then, so every sample is in the past. */
function lastHour(): number {
  return Math.floor(Date.now() / 3_600_000) * 3_600_000 - 3_600_000
}

/**
 * The photos in the simulated library, newest first: the drawn samples, plus what the app saved, less what it
 * deleted.
 */
export function libraryPhotos(platform: Platform): LibraryPhoto[] {
  const newest = lastHour()
  const deleted = new Set(readJson<string[]>(DELETED_KEY) ?? [])
  const favorites = readJson<Record<string, boolean>>(FAVORITES_KEY) ?? {}
  const samples = SAMPLES.map((spec, index): LibraryPhoto => {
    const id = assetId(index, platform)
    const number = SAMPLES.length - index
    const creationTime = newest - spec.daysAgo * 86_400_000 - index * 7 * 60_000
    return {
      id,
      filename: platform === 'ios' ? `IMG_${String(4000 + number).padStart(4, '0')}.JPG` : pixelFilename(creationTime),
      width: spec.portrait ? 1200 : 1600,
      height: spec.portrait ? 1600 : 1200,
      // A little earlier for each sample, so they sort the same way every time.
      creationTime,
      favorite: favorites[id] ?? spec.favorite ?? false,
      location: spec.place === undefined ? null : PLACES[spec.place],
      source: { kind: 'sample', scene: spec.scene, seed: spec.seed },
    }
  })
  const saved = (readJson<LibraryPhoto[]>(SAVED_KEY) ?? []).filter((photo) => photo.id.startsWith(platform === 'ios' ? 'S' : '2'))
  return [...saved.map((photo) => ({ ...photo, favorite: favorites[photo.id] ?? photo.favorite })), ...samples]
    .filter((photo) => !deleted.has(photo.id))
    .sort((a, b) => b.creationTime - a.creationTime)
}

/** A Pixel camera's file name: `PXL_20261202_143012345.jpg`. */
function pixelFilename(time: number): string {
  const date = new Date(time)
  const pad = (value: number, length = 2) => String(value).padStart(length, '0')
  return `PXL_${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}${pad(date.getMilliseconds(), 3)}.jpg`
}

export function libraryPhoto(platform: Platform, id: string): LibraryPhoto | null {
  return libraryPhotos(platform).find((photo) => photo.id === id) ?? null
}

/** Saves an image to the simulated library, re-encoded small enough to keep in localStorage. */
export async function saveToLibrary(platform: Platform, uri: string, filename?: string): Promise<LibraryPhoto> {
  const image = await loadImage(uri)
  const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
  const saved = readJson<LibraryPhoto[]>(SAVED_KEY) ?? []
  const now = Date.now()
  const id = platform === 'ios' ? `S${now.toString(16).toUpperCase()}-0C3D-4E5F-8A9B-000000000000/L0/001` : String(2000000000 + saved.length)
  const photo: LibraryPhoto = {
    id,
    filename: filename ?? (platform === 'ios' ? `IMG_${String(5000 + saved.length)}.JPG` : `IMG_${now}.jpg`),
    width: canvas.width,
    height: canvas.height,
    creationTime: now,
    favorite: false,
    location: null,
    source: { kind: 'saved', uri: canvas.toDataURL('image/jpeg', 0.8) },
  }
  // The oldest saved photos go first when storage is full.
  const next = [photo, ...saved]
  while (next.length > 0 && !writeJson(SAVED_KEY, next)) {
    next.pop()
  }
  return photo
}

export function deleteFromLibrary(ids: string[]): void {
  const deleted = new Set(readJson<string[]>(DELETED_KEY) ?? [])
  ids.forEach((id) => deleted.add(id))
  writeJson(DELETED_KEY, [...deleted])
}

export function setLibraryFavorite(id: string, favorite: boolean): void {
  writeJson(FAVORITES_KEY, { ...(readJson<Record<string, boolean>>(FAVORITES_KEY) ?? {}), [id]: favorite })
}

export type LibraryAlbum = { id: string; title: string; type: 'album' | 'smartAlbum'; assetIds: string[] }

type StoredAlbums = { created: { id: string; title: string; assetIds: string[] }[]; edits: Record<string, { added: string[]; removed: string[] }>; deleted: string[] }

const ALBUMS_KEY = 'web-sim:expo-media-library:albums'
const FOOD: SceneKind[] = ['salad', 'coffee']
const TRAVEL: SceneKind[] = ['mountains', 'lake', 'beach', 'city', 'aurora', 'dunes']

function storedAlbums(): StoredAlbums {
  return readJson<StoredAlbums>(ALBUMS_KEY) ?? { created: [], edits: {}, deleted: [] }
}

/**
 * The library's albums. iOS has its smart albums (Recents, Favorites) and two of the user's own; Android has its
 * folders: Camera for the photos taken, Pictures for the ones apps saved. Plus any the app created.
 */
export function libraryAlbums(platform: Platform): LibraryAlbum[] {
  const photos = libraryPhotos(platform)
  const ids = (filter: (photo: LibraryPhoto) => boolean) => photos.filter(filter).map((photo) => photo.id)
  const scene = (kinds: SceneKind[]) => (photo: LibraryPhoto) => photo.source.kind === 'sample' && kinds.includes(photo.source.scene)
  const builtIn: LibraryAlbum[] =
    platform === 'ios'
      ? [
          { id: 'A1E0C0DE-0000-4000-8000-000000000001/L0/040', title: 'Recents', type: 'smartAlbum', assetIds: ids(() => true) },
          { id: 'A1E0C0DE-0000-4000-8000-000000000002/L0/040', title: 'Favorites', type: 'smartAlbum', assetIds: ids((photo) => photo.favorite) },
          { id: 'A1E0C0DE-0000-4000-8000-000000000003/L0/040', title: 'Food', type: 'album', assetIds: ids(scene(FOOD)) },
          { id: 'A1E0C0DE-0000-4000-8000-000000000004/L0/040', title: 'Travel', type: 'album', assetIds: ids(scene(TRAVEL)) },
        ]
      : [
          { id: '-1739773001', title: 'Camera', type: 'album', assetIds: ids((photo) => photo.source.kind === 'sample') },
          { id: '-1617409521', title: 'Pictures', type: 'album', assetIds: ids((photo) => photo.source.kind === 'saved') },
        ]
  const stored = storedAlbums()
  const existing = new Set(photos.map((photo) => photo.id))
  return [...builtIn, ...stored.created.map((album) => ({ ...album, type: 'album' as const }))]
    .filter((album) => !stored.deleted.includes(album.id))
    .map((album) => {
      const edit = stored.edits[album.id]
      const assetIds = edit === undefined ? album.assetIds : [...album.assetIds.filter((id) => !edit.removed.includes(id)), ...edit.added.filter((id) => !album.assetIds.includes(id))]
      return { ...album, assetIds: assetIds.filter((id) => existing.has(id)) }
    })
    .filter((album) => album.type === 'smartAlbum' || album.assetIds.length > 0 || stored.created.some((created) => created.id === album.id))
}

export function createLibraryAlbum(platform: Platform, title: string, assetIds: string[]): LibraryAlbum {
  const stored = storedAlbums()
  const id = platform === 'ios' ? `${crypto.randomUUID().toUpperCase()}/L0/040` : String(-1000000000 - stored.created.length)
  stored.created.push({ id, title, assetIds })
  writeJson(ALBUMS_KEY, stored)
  return { id, title, type: 'album', assetIds }
}

export function deleteLibraryAlbums(ids: string[]): void {
  const stored = storedAlbums()
  stored.created = stored.created.filter((album) => !ids.includes(album.id))
  stored.deleted = [...new Set([...stored.deleted, ...ids])]
  writeJson(ALBUMS_KEY, stored)
}

export function editLibraryAlbum(id: string, change: { add?: string[]; remove?: string[] }): void {
  const stored = storedAlbums()
  const edit = stored.edits[id] ?? { added: [], removed: [] }
  for (const asset of change.add ?? []) {
    edit.added = [...new Set([...edit.added, asset])]
    edit.removed = edit.removed.filter((other) => other !== asset)
  }
  for (const asset of change.remove ?? []) {
    edit.removed = [...new Set([...edit.removed, asset])]
    edit.added = edit.added.filter((other) => other !== asset)
  }
  stored.edits[id] = edit
  writeJson(ALBUMS_KEY, stored)
}

const CHANGE_EVENT = 'web-sim:media-library-change'

/** Tells the app's listeners that the library changed, as the OS does. */
export function emitLibraryChange(change: { insertedAssets?: string[]; deletedAssets?: string[]; updatedAssets?: string[] }): void {
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: { hasIncrementalChanges: true, ...change } }))
}

export function onLibraryChange(listener: (change: { hasIncrementalChanges: boolean; insertedAssets?: string[]; deletedAssets?: string[]; updatedAssets?: string[] }) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent).detail)
  window.addEventListener(CHANGE_EVENT, handler)
  return () => window.removeEventListener(CHANGE_EVENT, handler)
}

/**
 * A library photo as a JPEG data URL, at its full size or scaled to fit `maxSize`. Samples are drawn again each
 * time, the same way from their seed.
 */
export async function photoDataUrl(photo: LibraryPhoto, options: { maxSize?: number; quality?: number } = {}): Promise<CapturedPhoto> {
  const scale = Math.min(1, (options.maxSize ?? Infinity) / Math.max(photo.width, photo.height))
  const width = Math.round(photo.width * scale)
  const height = Math.round(photo.height * scale)
  if (photo.source.kind === 'saved') {
    if (scale === 1) {
      return { uri: photo.source.uri, width, height }
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(await loadImage(photo.source.uri), 0, 0, width, height)
    return { uri: canvas.toDataURL('image/jpeg', options.quality ?? 0.8), width, height }
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  drawSample(canvas.getContext('2d')!, photo.source.scene, photo.source.seed, width, height)
  return { uri: canvas.toDataURL('image/jpeg', Math.min(options.quality ?? 0.9, 0.92)), width, height }
}

/** A thumbnail URL for a library photo, for grids. */
export function photoThumbnail(photo: LibraryPhoto, size = 220): string {
  if (photo.source.kind === 'saved') {
    return photo.source.uri
  }
  const scale = size / Math.min(photo.width, photo.height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(photo.width * scale)
  canvas.height = Math.round(photo.height * scale)
  drawSample(canvas.getContext('2d')!, photo.source.scene, photo.source.seed, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.8)
}

/**
 * Crops an image to an aspect ratio about its centre, as the system's crop step does by default.
 */
export async function cropToAspect(photo: CapturedPhoto, aspect: [number, number], quality = 0.9): Promise<CapturedPhoto> {
  const target = aspect[0] / aspect[1]
  let width = photo.width
  let height = photo.height
  if (width / height > target) {
    width = Math.round(height * target)
  } else {
    height = Math.round(width / target)
  }
  if (width === photo.width && height === photo.height) {
    return photo
  }
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const image = await loadImage(photo.uri)
  canvas.getContext('2d')!.drawImage(image, (photo.width - width) / 2, (photo.height - height) / 2, width, height, 0, 0, width, height)
  return { uri: canvas.toDataURL('image/jpeg', Math.min(quality, 0.92)), width, height }
}

/** The bytes a data URL holds, and its base64 payload. */
export function dataUrlInfo(uri: string): { base64: string; size: number; mimeType: string } {
  const comma = uri.indexOf(',')
  const base64 = uri.slice(comma + 1)
  const mimeType = uri.slice(5, uri.indexOf(';'))
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0
  return { base64, size: Math.floor((base64.length * 3) / 4) - padding, mimeType }
}

function loadImage(uri: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Could not load the image at ${uri.slice(0, 60)}`))
    image.src = uri
  })
}

// ---------------------------------------------------------------------------------------------------------------
// The camera

/**
 * One frame of the simulated camera feed at time `t` (seconds): a drawn scene, plainly not a real photo, that moves
 * a little as a hand-held phone would. The back camera looks out over a park; the front one at a figure indoors.
 * The preview of the front camera is mirrored by whoever draws it, as phones mirror it.
 */
export function drawCameraFrame(ctx: CanvasRenderingContext2D, width: number, height: number, t: number, facing: CameraFacing, zoom = 0) {
  ctx.save()
  const sway = Math.min(width, height) * 0.006
  const scale = 1.04 + zoom * 3
  ctx.translate(width / 2 + Math.sin(t * 0.9) * sway, height / 2 + Math.cos(t * 1.3) * sway)
  ctx.scale(scale, scale)
  ctx.translate(-width / 2, -height / 2)
  if (facing === 'back') {
    drawPark(ctx, width, height, t)
  } else {
    drawSelfie(ctx, width, height, t)
  }
  ctx.restore()
  vignette(ctx, width, height, 0.35)
  grain(ctx, width, height, Math.floor(t * 24), 0.05)
  // A mark in the corner, so a captured frame is never taken for a real photo.
  const size = Math.max(9, Math.round(Math.min(width, height) * 0.022))
  ctx.font = `600 ${size}px -apple-system, system-ui, sans-serif`
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
  ctx.textAlign = 'right'
  ctx.textBaseline = 'bottom'
  ctx.fillText('web-sim', width - size, height - size)
}

/**
 * Takes a picture with the simulated camera: the current frame, in the device's orientation, as a JPEG data URL.
 * The front camera's picture is not mirrored unless `mirror` is set, as on the device.
 */
export function capturePhoto(options: { facing: CameraFacing; orientation?: Orientation; mirror?: boolean; quality?: number; zoom?: number }): CapturedPhoto {
  const [long, short] = options.facing === 'back' ? [2016, 1512] : [1440, 1080]
  const portrait = options.orientation !== 'landscape'
  const canvas = document.createElement('canvas')
  canvas.width = portrait ? short : long
  canvas.height = portrait ? long : short
  const ctx = canvas.getContext('2d')!
  if (options.mirror) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }
  drawCameraFrame(ctx, canvas.width, canvas.height, performance.now() / 1000, options.facing, options.zoom)
  const quality = Math.min(Math.max(options.quality ?? 0.9, 0.1), 0.92)
  return { uri: canvas.toDataURL('image/jpeg', quality), width: canvas.width, height: canvas.height }
}

function drawPark(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const horizon = h * 0.58
  linear(ctx, 0, 0, 0, horizon, ['#5b9be0', '#a7cdf0', '#e3eef6'])
  ctx.fillRect(0, 0, w, horizon + 2)
  // Clouds drift across.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  for (let i = 0; i < 4; i++) {
    const span = w * 1.6
    const x = ((i * 0.31 * span + t * w * 0.012 * (1 + i * 0.3)) % span) - w * 0.3
    cloud(ctx, x, h * (0.1 + i * 0.07), w * (0.12 + (i % 2) * 0.05))
  }
  hills(ctx, w, horizon, h * 0.08, '#8fae9a', 3)
  hills(ctx, w, horizon + h * 0.03, h * 0.05, '#6f9a6c', 7)
  linear(ctx, 0, horizon, 0, h, ['#6c9c4f', '#4f7f37', '#3a6328'])
  ctx.fillRect(0, horizon + h * 0.03, w, h)
  // A path into the distance.
  ctx.fillStyle = '#c9b48c'
  ctx.beginPath()
  ctx.moveTo(w * 0.47, horizon + h * 0.03)
  ctx.lineTo(w * 0.53, horizon + h * 0.03)
  ctx.lineTo(w * 0.85, h)
  ctx.lineTo(w * 0.25, h)
  ctx.closePath()
  ctx.fill()
  // Trees, the near one swaying.
  tree(ctx, w * 0.18, horizon + h * 0.1, h * 0.32, Math.sin(t * 1.1) * 0.015)
  tree(ctx, w * 0.82, horizon + h * 0.05, h * 0.2, Math.sin(t * 0.8 + 1) * 0.01)
  tree(ctx, w * 0.66, horizon + h * 0.035, h * 0.12, 0)
  // A bench.
  ctx.fillStyle = '#6b4a2f'
  ctx.fillRect(w * 0.6, h * 0.74, w * 0.22, h * 0.018)
  ctx.fillRect(w * 0.6, h * 0.71, w * 0.22, h * 0.012)
  ctx.fillRect(w * 0.62, h * 0.74, w * 0.012, h * 0.05)
  ctx.fillRect(w * 0.79, h * 0.74, w * 0.012, h * 0.05)
}

function drawSelfie(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  linear(ctx, 0, 0, w, h, ['#e9d9c4', '#d8c3a8', '#b99c7d'])
  ctx.fillRect(0, 0, w, h)
  // A window behind, bright.
  ctx.fillStyle = 'rgba(255, 252, 240, 0.85)'
  ctx.fillRect(w * 0.62, h * 0.08, w * 0.32, h * 0.34)
  ctx.fillStyle = '#c4ab8c'
  ctx.fillRect(w * 0.775, h * 0.08, w * 0.012, h * 0.34)
  ctx.fillRect(w * 0.62, h * 0.245, w * 0.32, h * 0.008)
  // A plant on a shelf.
  ctx.fillStyle = '#9a6b4c'
  ctx.fillRect(w * 0.05, h * 0.44, w * 0.14, h * 0.06)
  ctx.fillStyle = '#4f7d4a'
  for (let i = 0; i < 6; i++) {
    ctx.beginPath()
    ctx.ellipse(w * (0.08 + i * 0.016), h * (0.41 - (i % 3) * 0.03), w * 0.025, h * 0.045, (i - 2.5) * 0.35, 0, Math.PI * 2)
    ctx.fill()
  }
  // The figure: head and shoulders, breathing and bobbing a little.
  const bob = Math.sin(t * 1.6) * h * 0.006
  const cx = w * 0.5 + Math.sin(t * 0.7) * w * 0.01
  ctx.fillStyle = '#3c5a7a'
  ctx.beginPath()
  ctx.ellipse(cx, h * 1.02 + bob, w * 0.46, h * 0.3, 0, Math.PI, 0)
  ctx.fill()
  ctx.fillStyle = '#c99b7b'
  ctx.fillRect(cx - w * 0.07, h * 0.6 + bob, w * 0.14, h * 0.14)
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.5 + bob, w * 0.17, h * 0.15, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#3b2a20'
  ctx.beginPath()
  ctx.ellipse(cx, h * 0.42 + bob, w * 0.18, h * 0.09, 0, Math.PI, 0)
  ctx.fill()
  ctx.fillStyle = 'rgba(50, 35, 25, 0.75)'
  ctx.beginPath()
  ctx.arc(cx - w * 0.06, h * 0.5 + bob, w * 0.012, 0, Math.PI * 2)
  ctx.arc(cx + w * 0.06, h * 0.5 + bob, w * 0.012, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(120, 60, 50, 0.7)'
  ctx.lineWidth = Math.max(1, w * 0.008)
  ctx.beginPath()
  ctx.arc(cx, h * 0.555 + bob, w * 0.05, 0.2 * Math.PI, 0.8 * Math.PI)
  ctx.stroke()
}

// ---------------------------------------------------------------------------------------------------------------
// The sample photos

function drawSample(ctx: CanvasRenderingContext2D, scene: SceneKind, seed: number, w: number, h: number) {
  const random = rng(seed)
  switch (scene) {
    case 'mountains':
      return mountains(ctx, w, h, random, false)
    case 'lake':
      return mountains(ctx, w, h, random, true)
    case 'beach':
      return beach(ctx, w, h, random)
    case 'city':
      return city(ctx, w, h, random)
    case 'forest':
      return forest(ctx, w, h, random)
    case 'dunes':
      return dunes(ctx, w, h, random)
    case 'aurora':
      return aurora(ctx, w, h, random)
    case 'salad':
      return salad(ctx, w, h, random)
    case 'coffee':
      return coffee(ctx, w, h, random)
    case 'bokeh':
      return bokeh(ctx, w, h, random)
  }
}

function finish(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  vignette(ctx, w, h, 0.3)
  grain(ctx, w, h, seed, 0.035)
}

function mountains(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number, lake: boolean) {
  const sunset = random() > 0.4
  const horizon = h * (lake ? 0.55 : 0.68)
  linear(ctx, 0, 0, 0, horizon, sunset ? ['#2c3e74', '#c4637a', '#f6b26b', '#fbe3a1'] : ['#3d7cc9', '#8cbbe8', '#dceaf5'])
  ctx.fillRect(0, 0, w, horizon)
  const sunX = w * (0.25 + random() * 0.5)
  glow(ctx, sunX, horizon * (sunset ? 0.82 : 0.3), Math.min(w, h) * 0.06, sunset ? '#fff1c1' : '#ffffff')
  const layers = sunset ? ['#8c5a7d', '#6a4170', '#45305a', '#2a1f3d'] : ['#9fb6cf', '#7590ad', '#4f6886', '#2f435c']
  layers.forEach((color, index) => {
    ridge(ctx, w, horizon - h * (0.28 - index * 0.06), horizon, h * (0.14 - index * 0.02), color, random)
  })
  if (lake) {
    // The water mirrors what is above it, darker and rippled.
    ctx.save()
    ctx.globalAlpha = 0.75
    ctx.translate(0, horizon * 2)
    ctx.scale(1, -1)
    ctx.drawImage(ctx.canvas, 0, 0, w, horizon, 0, 0, w, horizon)
    ctx.restore()
    ctx.fillStyle = 'rgba(20, 30, 60, 0.35)'
    ctx.fillRect(0, horizon, w, h - horizon)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'
    for (let i = 0; i < 40; i++) {
      const y = horizon + (h - horizon) * random()
      ctx.lineWidth = 1 + random() * 2
      ctx.beginPath()
      const x = w * random()
      ctx.moveTo(x, y)
      ctx.lineTo(x + w * (0.05 + random() * 0.15), y)
      ctx.stroke()
    }
  } else {
    linear(ctx, 0, horizon, 0, h, sunset ? ['#2a1f3d', '#1a1428'] : ['#3d5a3a', '#26391f'])
    ctx.fillRect(0, horizon, w, h - horizon)
    for (let i = 0; i < 14; i++) {
      pine(ctx, w * random(), horizon + (h - horizon) * (0.3 + random() * 0.7), h * (0.08 + random() * 0.1), sunset ? '#120d1c' : '#1b2a16')
    }
  }
  finish(ctx, w, h, 3)
}

function beach(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  const horizon = h * (0.42 + random() * 0.08)
  linear(ctx, 0, 0, 0, horizon, ['#4a90d9', '#9ccbef', '#f4e7cf'])
  ctx.fillRect(0, 0, w, horizon)
  glow(ctx, w * (0.2 + random() * 0.6), horizon * 0.35, Math.min(w, h) * 0.05, '#fffbe8')
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (let i = 0; i < 3; i++) {
    cloud(ctx, w * random(), horizon * (0.15 + random() * 0.4), w * (0.08 + random() * 0.08))
  }
  linear(ctx, 0, horizon, 0, h * 0.75, ['#1f6fa8', '#2f9fc2', '#6fd0d6'])
  ctx.fillRect(0, horizon, w, h)
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'
  for (let i = 0; i < 30; i++) {
    const y = horizon + (h * 0.75 - horizon) * Math.pow(random(), 0.7)
    ctx.lineWidth = 1 + (y - horizon) / h * 6
    ctx.beginPath()
    const x = w * random()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w * (0.04 + random() * 0.12), y)
    ctx.stroke()
  }
  // Sand with a wet edge and foam.
  const shore = h * 0.7
  ctx.fillStyle = '#e8d3a8'
  wave(ctx, w, shore, h, h * 0.02, random)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)'
  wave(ctx, w, shore - h * 0.005, shore + h * 0.012, h * 0.02, random)
  ctx.fillStyle = '#d9c08f'
  wave(ctx, w, shore + h * 0.06, h, h * 0.01, random)
  // A palm leaning in from the side.
  const base = random() > 0.5 ? w * 0.9 : w * 0.1
  const lean = base > w / 2 ? -1 : 1
  ctx.strokeStyle = '#5a4030'
  ctx.lineWidth = w * 0.025
  ctx.beginPath()
  ctx.moveTo(base, h)
  ctx.quadraticCurveTo(base + lean * w * 0.02, h * 0.6, base + lean * w * 0.12, h * 0.35)
  ctx.stroke()
  ctx.fillStyle = '#2f5b2a'
  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2
    ctx.beginPath()
    ctx.ellipse(base + lean * w * 0.12 + Math.cos(angle) * w * 0.08, h * 0.35 + Math.sin(angle) * h * 0.03, w * 0.1, h * 0.015, angle, 0, Math.PI * 2)
    ctx.fill()
  }
  finish(ctx, w, h, 7)
}

function city(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h, ['#0b1026', '#1d2756', '#5b3f78', '#c26b6b'])
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (let i = 0; i < 80; i++) {
    ctx.fillRect(w * random(), h * 0.5 * random(), 1.5, 1.5)
  }
  glow(ctx, w * (0.15 + random() * 0.7), h * 0.15, Math.min(w, h) * 0.035, '#f4f1e0')
  for (let row = 0; row < 2; row++) {
    let x = -w * 0.05
    while (x < w) {
      const bw = w * (0.07 + random() * 0.09)
      const bh = h * (row === 0 ? 0.25 + random() * 0.35 : 0.15 + random() * 0.25)
      const top = h - bh
      ctx.fillStyle = row === 0 ? '#1a1d33' : '#0d0f1d'
      ctx.fillRect(x, top, bw, bh)
      const cols = Math.max(2, Math.floor(bw / (w * 0.018)))
      const rows = Math.floor(bh / (h * 0.022))
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (random() > (row === 0 ? 0.55 : 0.7)) {
            ctx.fillStyle = random() > 0.2 ? 'rgba(255, 210, 120, 0.85)' : 'rgba(170, 220, 255, 0.8)'
            ctx.fillRect(x + (c + 0.25) * (bw / cols), top + (r + 0.4) * (h * 0.022), (bw / cols) * 0.5, h * 0.011)
          }
        }
      }
      x += bw + w * 0.01
    }
  }
  finish(ctx, w, h, 13)
}

function forest(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h, ['#cfe3d6', '#9fc4ae', '#4e7a5d'])
  ctx.fillRect(0, 0, w, h)
  // Light through the trees.
  ctx.save()
  ctx.globalAlpha = 0.18
  ctx.fillStyle = '#fff8dc'
  for (let i = 0; i < 5; i++) {
    const x = w * random()
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + w * 0.08, 0)
    ctx.lineTo(x + w * 0.35, h)
    ctx.lineTo(x + w * 0.2, h)
    ctx.fill()
  }
  ctx.restore()
  const colors = ['#7fa58c', '#5c8a6c', '#3e6b4f', '#244a33', '#15301f']
  colors.forEach((color, layer) => {
    const count = 6 + layer * 3
    for (let i = 0; i < count; i++) {
      pine(ctx, w * (i / count + random() * 0.08), h * (0.6 + layer * 0.09), h * (0.16 + layer * 0.06 + random() * 0.08), color)
    }
  })
  ctx.fillStyle = '#1d2e1c'
  ctx.fillRect(0, h * 0.95, w, h * 0.05)
  finish(ctx, w, h, 5)
}

function dunes(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h * 0.5, ['#f09a5a', '#f7c88a', '#fbe5bf'])
  ctx.fillRect(0, 0, w, h)
  glow(ctx, w * (0.3 + random() * 0.4), h * 0.3, Math.min(w, h) * 0.07, '#fff3d6')
  const shades = [
    ['#e3a467', '#c47d43'],
    ['#d48e52', '#a9632f'],
    ['#c27a3f', '#8f4f22'],
  ]
  shades.forEach(([light, dark], index) => {
    const top = h * (0.45 + index * 0.13)
    const peak = w * (0.2 + random() * 0.6)
    ctx.fillStyle = light
    ctx.beginPath()
    ctx.moveTo(0, top + h * 0.08)
    ctx.quadraticCurveTo(peak * 0.6, top - h * 0.02, peak, top)
    ctx.quadraticCurveTo(peak + (w - peak) * 0.5, top + h * 0.05, w, top + h * 0.09)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.fill()
    ctx.fillStyle = dark
    ctx.beginPath()
    ctx.moveTo(peak, top)
    ctx.quadraticCurveTo(peak + w * 0.1, top + h * 0.15, peak - w * 0.05, h)
    ctx.lineTo(w, h)
    ctx.lineTo(w, top + h * 0.09)
    ctx.quadraticCurveTo(peak + (w - peak) * 0.5, top + h * 0.05, peak, top)
    ctx.fill()
  })
  finish(ctx, w, h, 6)
}

function aurora(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, 0, h, ['#030814', '#0a1a33', '#12324a'])
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
  for (let i = 0; i < 160; i++) {
    const size = random() * 1.8 + 0.4
    ctx.fillRect(w * random(), h * 0.75 * random(), size, size)
  }
  ctx.save()
  ctx.filter = `blur(${Math.round(Math.min(w, h) * 0.03)}px)`
  ctx.globalCompositeOperation = 'lighter'
  const bands = [
    ['rgba(60, 255, 160, 0.5)', 0.3],
    ['rgba(80, 200, 255, 0.35)', 0.42],
    ['rgba(190, 90, 255, 0.3)', 0.22],
  ] as const
  for (const [color, y] of bands) {
    ctx.strokeStyle = color
    ctx.lineWidth = h * 0.08
    ctx.beginPath()
    ctx.moveTo(-w * 0.1, h * (y + random() * 0.1))
    ctx.bezierCurveTo(w * 0.3, h * (y - 0.15 + random() * 0.1), w * 0.6, h * (y + 0.2 * random()), w * 1.1, h * (y - 0.1 + random() * 0.1))
    ctx.stroke()
  }
  ctx.restore()
  ridge(ctx, w, h * 0.72, h, h * 0.08, '#050a10', random)
  finish(ctx, w, h, 2)
}

function salad(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  wood(ctx, w, h, random)
  const cx = w * 0.5
  const cy = h * 0.5
  const r = Math.min(w, h) * 0.36
  shadowed(ctx, () => circle(ctx, cx, cy, r, '#f4f1ec'))
  circle(ctx, cx, cy, r * 0.82, '#e9e4dc')
  const greens = ['#4f8a3c', '#6aa84f', '#86c06a', '#3b6e2c']
  for (let i = 0; i < 70; i++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * r * 0.72
    ctx.fillStyle = greens[i % greens.length]
    ctx.beginPath()
    ctx.ellipse(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.12, r * 0.06, random() * Math.PI, 0, Math.PI * 2)
    ctx.fill()
  }
  for (let i = 0; i < 8; i++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * r * 0.6
    circle(ctx, cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.08, '#d9412b')
    circle(ctx, cx + Math.cos(angle) * distance - r * 0.02, cy + Math.sin(angle) * distance - r * 0.02, r * 0.025, 'rgba(255,255,255,0.35)')
  }
  for (let i = 0; i < 10; i++) {
    const angle = random() * Math.PI * 2
    const distance = Math.sqrt(random()) * r * 0.6
    ctx.fillStyle = '#f2e3a0'
    ctx.fillRect(cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance, r * 0.08, r * 0.08)
  }
  // A fork beside the bowl.
  ctx.fillStyle = '#c9ccd1'
  const fx = cx + r * 1.2 > w * 0.95 ? cx - r * 1.2 : cx + r * 1.2
  ctx.fillRect(fx - r * 0.02, cy - r * 0.3, r * 0.04, r * 0.9)
  for (let i = -1.5; i <= 1.5; i++) {
    ctx.fillRect(fx + i * r * 0.035 - r * 0.008, cy - r * 0.55, r * 0.016, r * 0.28)
  }
  finish(ctx, w, h, 9)
}

function coffee(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  wood(ctx, w, h, random)
  const cx = w * (0.45 + random() * 0.1)
  const cy = h * (0.45 + random() * 0.1)
  const r = Math.min(w, h) * 0.3
  shadowed(ctx, () => circle(ctx, cx, cy, r * 1.15, '#f6f4f0'))
  circle(ctx, cx, cy, r * 0.95, '#ebe7e1')
  circle(ctx, cx, cy, r * 0.8, '#ffffff')
  circle(ctx, cx, cy, r * 0.7, '#6b3f22')
  radial(ctx, cx, cy, r * 0.7, ['#c8925f', '#8a5530', '#5a3219'])
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.7, 0, Math.PI * 2)
  ctx.fill()
  // A latte-art heart.
  ctx.fillStyle = '#f3e6d3'
  ctx.beginPath()
  ctx.arc(cx - r * 0.13, cy - r * 0.08, r * 0.17, 0, Math.PI * 2)
  ctx.arc(cx + r * 0.13, cy - r * 0.08, r * 0.17, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(cx - r * 0.29, cy - r * 0.02)
  ctx.lineTo(cx + r * 0.29, cy - r * 0.02)
  ctx.lineTo(cx, cy + r * 0.32)
  ctx.fill()
  // The handle and a spoon.
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(cx + r * 0.78, cy - r * 0.08, r * 0.3, r * 0.16)
  ctx.fillStyle = '#c9ccd1'
  ctx.beginPath()
  ctx.ellipse(cx - r * 0.2, cy + r * 1.0, r * 0.1, r * 0.06, 0.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.translate(cx - r * 0.2, cy + r * 1.0)
  ctx.rotate(0.2)
  ctx.fillRect(r * 0.08, -r * 0.015, r * 0.6, r * 0.03)
  ctx.restore()
  finish(ctx, w, h, 4)
}

function bokeh(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, w, h, ['#1b1030', '#3a1d4f', '#14243f'])
  ctx.fillRect(0, 0, w, h)
  const hues = [30, 45, 320, 200, 280]
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 45; i++) {
    const r = Math.min(w, h) * (0.03 + random() * 0.08)
    const hue = hues[Math.floor(random() * hues.length)]
    const x = w * random()
    const y = h * random() * 0.8
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, `hsla(${hue}, 90%, 70%, 0.35)`)
    gradient.addColorStop(0.8, `hsla(${hue}, 90%, 60%, 0.25)`)
    gradient.addColorStop(1, `hsla(${hue}, 90%, 60%, 0)`)
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  // Flowers in focus at the bottom.
  for (let i = 0; i < 5; i++) {
    const x = w * (0.1 + i * 0.2 + random() * 0.05)
    const y = h * (0.78 + random() * 0.12)
    ctx.strokeStyle = '#2e5a2c'
    ctx.lineWidth = Math.max(2, w * 0.008)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + w * 0.01, h)
    ctx.stroke()
    const r = Math.min(w, h) * 0.035
    for (let p = 0; p < 6; p++) {
      const angle = (p / 6) * Math.PI * 2
      circle(ctx, x + Math.cos(angle) * r, y + Math.sin(angle) * r, r * 0.75, i % 2 ? '#f7c4d8' : '#fbe7a1')
    }
    circle(ctx, x, y, r * 0.55, '#e5a32b')
  }
  finish(ctx, w, h, 12)
}

// ---------------------------------------------------------------------------------------------------------------
// Drawing helpers

function rng(seed: number): () => number {
  let state = seed * 2654435761
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let x = Math.imul(state ^ (state >>> 15), 1 | state)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
}

function linear(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, colors: string[]) {
  const gradient = ctx.createLinearGradient(x0, y0, x1, y1)
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color))
  ctx.fillStyle = gradient
}

function radial(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colors: string[]) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color))
  ctx.fillStyle = gradient
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const gradient = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 5)
  gradient.addColorStop(0, `${color}aa`)
  gradient.addColorStop(1, `${color}00`)
  ctx.fillStyle = gradient
  ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10)
  circle(ctx, x, y, r, color)
}

function cloud(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  const puffs = [
    [0, 0, 1, 0.32],
    [0.35, -0.18, 0.5, 0.32],
    [-0.3, -0.1, 0.45, 0.28],
  ]
  ctx.beginPath()
  for (const [dx, dy, rx, ry] of puffs) {
    ctx.moveTo(x + dx * size + rx * size, y + dy * size)
    ctx.ellipse(x + dx * size, y + dy * size, rx * size, ry * size, 0, 0, Math.PI * 2)
  }
  ctx.fill()
}

function hills(ctx: CanvasRenderingContext2D, w: number, base: number, height: number, color: string, phase: number) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, base)
  for (let x = 0; x <= w; x += w / 24) {
    ctx.lineTo(x, base - height * (0.5 + 0.5 * Math.sin(x / w * 5 + phase)) * (0.6 + 0.4 * Math.sin(x / w * 13 + phase * 2)))
  }
  ctx.lineTo(w, base + height)
  ctx.lineTo(0, base + height)
  ctx.fill()
}

function ridge(ctx: CanvasRenderingContext2D, w: number, top: number, bottom: number, roughness: number, color: string, random: () => number) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, bottom)
  let y = top + roughness * random()
  ctx.lineTo(0, y)
  const steps = 14
  for (let i = 1; i <= steps; i++) {
    y = Math.min(bottom, Math.max(top - roughness, y + (random() - 0.5) * roughness * 1.6))
    ctx.lineTo((w * i) / steps, y)
  }
  ctx.lineTo(w, bottom)
  ctx.fill()
}

function pine(ctx: CanvasRenderingContext2D, x: number, base: number, height: number, color: string) {
  ctx.fillStyle = color
  for (let tier = 0; tier < 3; tier++) {
    const top = base - height * (0.45 + tier * 0.27)
    const width = height * (0.32 - tier * 0.07)
    ctx.beginPath()
    ctx.moveTo(x, top - height * 0.2)
    ctx.lineTo(x + width, base - height * tier * 0.27)
    ctx.lineTo(x - width, base - height * tier * 0.27)
    ctx.fill()
  }
  ctx.fillRect(x - height * 0.025, base - height * 0.05, height * 0.05, height * 0.1)
}

function tree(ctx: CanvasRenderingContext2D, x: number, base: number, height: number, sway: number) {
  ctx.save()
  ctx.translate(x, base)
  ctx.rotate(sway)
  ctx.fillStyle = '#5b4030'
  ctx.fillRect(-height * 0.04, -height * 0.55, height * 0.08, height * 0.55)
  const leaves = ['#3f6e33', '#4f8240', '#5f9a4c']
  leaves.forEach((color, index) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.ellipse(-height * 0.12 + index * height * 0.12, -height * (0.7 + (index % 2) * 0.12), height * 0.24, height * 0.22, 0, 0, Math.PI * 2)
    ctx.fill()
  })
  ctx.restore()
}

function wave(ctx: CanvasRenderingContext2D, w: number, top: number, bottom: number, amplitude: number, random: () => number) {
  ctx.beginPath()
  ctx.moveTo(0, bottom)
  ctx.lineTo(0, top)
  const phase = random() * Math.PI * 2
  for (let x = 0; x <= w; x += w / 20) {
    ctx.lineTo(x, top + Math.sin(x / w * 6 + phase) * amplitude)
  }
  ctx.lineTo(w, bottom)
  ctx.fill()
}

function wood(ctx: CanvasRenderingContext2D, w: number, h: number, random: () => number) {
  linear(ctx, 0, 0, w, h, ['#a87b56', '#8f6443', '#7a5337'])
  ctx.fillRect(0, 0, w, h)
  const plank = h / 5
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = `rgba(60, 35, 20, ${0.1 + random() * 0.15})`
    ctx.fillRect(0, i * plank, w, plank)
    ctx.fillStyle = 'rgba(40, 22, 12, 0.5)'
    ctx.fillRect(0, i * plank, w, Math.max(1, h * 0.003))
    ctx.strokeStyle = 'rgba(50, 30, 15, 0.18)'
    ctx.lineWidth = 1
    for (let g = 0; g < 6; g++) {
      const y = i * plank + plank * random()
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.bezierCurveTo(w * 0.3, y + plank * 0.1, w * 0.6, y - plank * 0.1, w, y)
      ctx.stroke()
    }
  }
}

function shadowed(ctx: CanvasRenderingContext2D, draw: () => void) {
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
  ctx.shadowBlur = Math.min(ctx.canvas.width, ctx.canvas.height) * 0.04
  ctx.shadowOffsetY = Math.min(ctx.canvas.width, ctx.canvas.height) * 0.015
  draw()
  ctx.restore()
}

function vignette(ctx: CanvasRenderingContext2D, w: number, h: number, strength: number) {
  const gradient = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75)
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0)')
  gradient.addColorStop(1, `rgba(0, 0, 0, ${strength})`)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, w, h)
}

/** Sensor noise: a small random tile, laid over the whole frame. */
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, strength: number) {
  const size = 96
  const tile = document.createElement('canvas')
  tile.width = size
  tile.height = size
  const tileCtx = tile.getContext('2d')!
  const image = tileCtx.createImageData(size, size)
  const random = rng(seed + 1)
  for (let i = 0; i < image.data.length; i += 4) {
    const value = random() * 255
    image.data[i] = value
    image.data[i + 1] = value
    image.data[i + 2] = value
    image.data[i + 3] = 255 * strength
  }
  tileCtx.putImageData(image, 0, 0)
  ctx.save()
  ctx.fillStyle = ctx.createPattern(tile, 'repeat')!
  ctx.globalCompositeOperation = 'overlay'
  ctx.fillRect(0, 0, w, h)
  ctx.restore()
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? null : (JSON.parse(raw) as T)
  } catch {
    return null
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}
