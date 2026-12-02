import { CodedError } from 'expo'
import {
  createLibraryAlbum,
  deleteFromLibrary,
  deleteLibraryAlbums,
  editLibraryAlbum,
  emitLibraryChange,
  getPermission,
  type LibraryAlbum,
  libraryAlbums,
  type LibraryPhoto,
  libraryPhoto,
  libraryPhotos,
  onLibraryChange,
  photoDataUrl,
  platform,
  requestPermission,
  saveToLibrary,
  setLibraryFavorite,
} from 'web-sim/runtime'

/**
 * `expo-media-library`'s native module over the simulator's photo library: the same photos and albums the photo
 * picker shows. Reading it needs the photo library permission, as on the device.
 */

function ensurePermission() {
  if (!getPermission('photos').granted) {
    throw new CodedError('ERR_NO_PERMISSIONS', 'Missing photo library permission')
  }
}

function photoOf(id: string): LibraryPhoto {
  ensurePermission()
  const photo = libraryPhoto(platform(), id)
  if (photo === null) {
    throw new CodedError('ERR_ASSET_NOT_FOUND', `Asset ${id} not found`)
  }
  return photo
}

function albumOf(id: string): LibraryAlbum {
  ensurePermission()
  const album = libraryAlbums(platform()).find((candidate) => candidate.id === id)
  if (album === undefined) {
    throw new CodedError('ERR_ALBUM_NOT_FOUND', `Album ${id} not found`)
  }
  return album
}

function metadata(photo: LibraryPhoto) {
  return {
    id: photo.id,
    filename: photo.filename,
    mediaType: 'image',
    width: photo.width,
    height: photo.height,
    duration: null,
    creationTime: photo.creationTime,
    modificationTime: photo.creationTime,
    isFavorite: photo.favorite,
    mediaSubtypes: [],
  }
}

function libraryPermission(response: ReturnType<typeof getPermission>) {
  return { ...response, accessPrivileges: response.granted ? 'all' : 'none' }
}

class NativeAsset {
  id: string
  constructor(id: string) {
    this.id = id
  }
  async getCreationTime() {
    return photoOf(this.id).creationTime
  }
  async getModificationTime() {
    return photoOf(this.id).creationTime
  }
  async getDuration() {
    photoOf(this.id)
    return null
  }
  async getFilename() {
    return photoOf(this.id).filename
  }
  async getWidth() {
    return photoOf(this.id).width
  }
  async getHeight() {
    return photoOf(this.id).height
  }
  async getShape() {
    const photo = photoOf(this.id)
    return { width: photo.width, height: photo.height }
  }
  async getMediaType() {
    photoOf(this.id)
    return 'image'
  }
  async getMediaSubtypes() {
    photoOf(this.id)
    return []
  }
  async getLivePhotoVideoUri() {
    return null
  }
  async getIsInCloud() {
    return false
  }
  async getOrientation() {
    return 0
  }
  async getUri() {
    return (await photoDataUrl(photoOf(this.id))).uri
  }
  async getInfo() {
    const photo = photoOf(this.id)
    return { ...metadata(photo), uri: (await photoDataUrl(photo)).uri }
  }
  async getAlbums() {
    photoOf(this.id)
    return libraryAlbums(platform())
      .filter((album) => album.type === 'album' && album.assetIds.includes(this.id))
      .map((album) => new NativeAlbum(album.id))
  }
  async getLocation() {
    return photoOf(this.id).location
  }
  async getExif() {
    const photo = photoOf(this.id)
    return { PixelXDimension: photo.width, PixelYDimension: photo.height, Orientation: 1 }
  }
  async getFavorite() {
    return photoOf(this.id).favorite
  }
  async setFavorite(isFavorite: boolean) {
    photoOf(this.id)
    setLibraryFavorite(this.id, isFavorite)
    emitLibraryChange({ updatedAssets: [this.id] })
  }
  async delete() {
    await NativeAsset.delete([this])
  }
  static async create(filePath: string, album?: NativeAlbum) {
    ensurePermission()
    const photo = await saveToLibrary(platform(), filePath)
    if (album !== undefined) {
      editLibraryAlbum(album.id, { add: [photo.id] })
    }
    emitLibraryChange({ insertedAssets: [photo.id] })
    return new NativeAsset(photo.id)
  }
  static async delete(assets: NativeAsset[]) {
    ensurePermission()
    deleteFromLibrary(assets.map((asset) => asset.id))
    emitLibraryChange({ deletedAssets: assets.map((asset) => asset.id) })
  }
}

class NativeAlbum {
  id: string
  constructor(id: string) {
    this.id = id
  }
  async getAssets() {
    return albumOf(this.id).assetIds.map((id) => new NativeAsset(id))
  }
  async getTitle() {
    return albumOf(this.id).title
  }
  async getAssetCount() {
    return albumOf(this.id).assetIds.length
  }
  async getType() {
    return albumOf(this.id).type
  }
  async delete() {
    await NativeAlbum.delete([this])
  }
  async add(assets: NativeAsset | NativeAsset[]) {
    albumOf(this.id)
    editLibraryAlbum(this.id, { add: (Array.isArray(assets) ? assets : [assets]).map((asset) => asset.id) })
  }
  async removeAssets(assets: NativeAsset[]) {
    albumOf(this.id)
    editLibraryAlbum(this.id, { remove: assets.map((asset) => asset.id) })
  }
  static async create(name: string, assetsRefs: (string | NativeAsset)[] = [], _moveAssets?: boolean) {
    ensurePermission()
    const ids: string[] = []
    for (const ref of assetsRefs) {
      // A string is a file to add; an asset is one already in the library.
      ids.push(typeof ref === 'string' ? (await saveToLibrary(platform(), ref)).id : ref.id)
    }
    return new NativeAlbum(createLibraryAlbum(platform(), name, ids).id)
  }
  static async delete(albums: NativeAlbum[], deleteAssets = false) {
    ensurePermission()
    if (deleteAssets) {
      deleteFromLibrary(albums.flatMap((album) => albumOf(album.id).assetIds))
    }
    deleteLibraryAlbums(albums.map((album) => album.id))
  }
  static async get(title: string) {
    ensurePermission()
    const album = libraryAlbums(platform()).find((candidate) => candidate.title === title)
    return album === undefined ? null : new NativeAlbum(album.id)
  }
  static async getAll() {
    ensurePermission()
    return libraryAlbums(platform())
      .filter((album) => album.type === 'album')
      .map((album) => new NativeAlbum(album.id))
  }
  static async getAlbumsMetadata() {
    ensurePermission()
    return libraryAlbums(platform())
      .filter((album) => album.type === 'album')
      .map((album) => ({ id: album.id, title: album.title, type: platform() === 'ios' ? album.type : null }))
  }
  static async getSmartAlbums() {
    ensurePermission()
    return libraryAlbums(platform())
      .filter((album) => album.type === 'smartAlbum')
      .map((album) => new NativeAlbum(album.id))
  }
}

type Comparable = 'creationTime' | 'modificationTime' | 'width' | 'height' | 'duration'
type Filter = (asset: ReturnType<typeof metadata>) => boolean

class NativeQuery {
  filters: Filter[] = []
  sort: { key: string; ascending: boolean }[] = []
  count: number | null = null
  skip = 0
  albumId: string | null = null

  private field(asset: ReturnType<typeof metadata>, field: string): unknown {
    return (asset as Record<string, unknown>)[field]
  }
  eq(field: string, value: unknown) {
    this.filters.push((asset) => this.field(asset, field) === value)
    return this
  }
  within(field: string, values: unknown[]) {
    this.filters.push((asset) => values.includes(this.field(asset, field)))
    return this
  }
  contains(field: string, value: unknown) {
    this.filters.push((asset) => (this.field(asset, field) as unknown[] | undefined)?.includes(value) ?? false)
    return this
  }
  gt(field: Comparable, value: number) {
    this.filters.push((asset) => Number(this.field(asset, field)) > value)
    return this
  }
  gte(field: Comparable, value: number) {
    this.filters.push((asset) => Number(this.field(asset, field)) >= value)
    return this
  }
  lt(field: Comparable, value: number) {
    this.filters.push((asset) => Number(this.field(asset, field)) < value)
    return this
  }
  lte(field: Comparable, value: number) {
    this.filters.push((asset) => Number(this.field(asset, field)) <= value)
    return this
  }
  limit(limit: number) {
    this.count = limit
    return this
  }
  offset(offset: number) {
    this.skip = offset
    return this
  }
  orderBy(descriptors: string | { key: string; ascending?: boolean } | (string | { key: string; ascending?: boolean })[]) {
    const list = Array.isArray(descriptors) ? descriptors : [descriptors]
    this.sort = list.map((item) => (typeof item === 'string' ? { key: item, ascending: true } : { key: item.key, ascending: item.ascending ?? true }))
    return this
  }
  album(album: NativeAlbum) {
    this.albumId = album.id
    return this
  }
  private run() {
    ensurePermission()
    const os = platform()
    const inAlbum = this.albumId === null ? null : new Set(albumOf(this.albumId).assetIds)
    let assets = libraryPhotos(os)
      .filter((photo) => inAlbum === null || inAlbum.has(photo.id))
      .map(metadata)
      .filter((asset) => this.filters.every((filter) => filter(asset)))
    for (const { key, ascending } of [...this.sort].reverse()) {
      assets = [...assets].sort((a, b) => {
        const order = Number(this.field(a, key) ?? 0) - Number(this.field(b, key) ?? 0)
        return ascending ? order : -order
      })
    }
    return assets.slice(this.skip, this.count === null ? undefined : this.skip + this.count)
  }
  async exe() {
    return this.run().map((asset) => new NativeAsset(asset.id))
  }
  async exeForMetadata() {
    return this.run()
  }
}

export const NativeMediaLibraryModule = {
  Asset: NativeAsset,
  Album: NativeAlbum,
  Query: NativeQuery,
  async getPermissionsAsync(_writeOnly?: boolean, _granular?: string[]) {
    return libraryPermission(getPermission('photos'))
  },
  async requestPermissionsAsync(_writeOnly?: boolean, _granular?: string[]) {
    return libraryPermission(await requestPermission('photos'))
  },
  async presentPermissionsPicker(_mediaTypes?: string[]) {},
  addListener(eventName: string, listener: (event: unknown) => void) {
    return { remove: eventName === 'mediaLibraryDidChange' ? onLibraryChange(listener) : () => undefined }
  },
  removeAllListeners(_eventName: string) {},
}
export { NativeAsset, NativeAlbum, NativeQuery }
