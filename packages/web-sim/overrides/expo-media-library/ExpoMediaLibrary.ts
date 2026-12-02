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
 * The legacy `expo-media-library` API (`expo-media-library/legacy`) over the simulator's photo library, the same
 * one the photo picker and the current API show. Assets' `uri`s are data URLs a `<Image>` can show, sized for lists;
 * `getAssetInfoAsync` gives the full-size `localUri`.
 */

type AssetsOptions = {
  first: number
  after?: string
  album?: string
  sortBy: string[]
  mediaType: string[]
  createdAfter?: number
  createdBefore?: number
}

function ensurePermission() {
  if (!getPermission('photos').granted) {
    throw new CodedError('E_NO_PERMISSIONS', 'Missing MEDIA_LIBRARY permissions.')
  }
}

function albumOf(id: string): LibraryAlbum {
  const album = libraryAlbums(platform()).find((candidate) => candidate.id === id)
  if (album === undefined) {
    throw new CodedError('E_ALBUM_NOT_FOUND', `Album ${id} not found`)
  }
  return album
}

function albumFor(photo: LibraryPhoto): string | undefined {
  return libraryAlbums(platform()).find((album) => album.type === 'album' && album.assetIds.includes(photo.id))?.id
}

async function asset(photo: LibraryPhoto) {
  return {
    id: photo.id,
    filename: photo.filename,
    uri: (await photoDataUrl(photo, { maxSize: 800, quality: 0.8 })).uri,
    mediaType: 'photo',
    mediaSubtypes: [],
    width: photo.width,
    height: photo.height,
    creationTime: photo.creationTime,
    modificationTime: photo.creationTime,
    duration: 0,
    albumId: albumFor(photo),
  }
}

function album(album: LibraryAlbum) {
  const photos = libraryPhotos(platform()).filter((photo) => album.assetIds.includes(photo.id))
  return {
    id: album.id,
    title: album.title,
    assetCount: album.assetIds.length,
    ...(platform() === 'ios' && {
      type: album.type,
      startTime: Math.min(...photos.map((photo) => photo.creationTime)),
      endTime: Math.max(...photos.map((photo) => photo.creationTime)),
    }),
  }
}

function libraryPermission(response: ReturnType<typeof getPermission>) {
  return { ...response, accessPrivileges: response.granted ? 'all' : 'none' }
}

export default {
  CHANGE_LISTENER_NAME: 'mediaLibraryDidChange',
  MediaType: { audio: 'audio', photo: 'photo', video: 'video', unknown: 'unknown' },
  SortBy: {
    default: 'default',
    mediaType: 'mediaType',
    width: 'width',
    height: 'height',
    creationTime: 'creationTime',
    modificationTime: 'modificationTime',
    duration: 'duration',
  },

  async getPermissionsAsync(_writeOnly?: boolean) {
    return libraryPermission(getPermission('photos'))
  },
  async requestPermissionsAsync(_writeOnly?: boolean) {
    return libraryPermission(await requestPermission('photos'))
  },
  async presentPermissionsPickerAsync() {},

  async getAssetsAsync(options: AssetsOptions) {
    ensurePermission()
    let photos = libraryPhotos(platform())
    if (!options.mediaType.includes('photo') && !options.mediaType.includes('all')) {
      photos = []
    }
    if (options.album) {
      const ids = new Set(albumOf(options.album).assetIds)
      photos = photos.filter((photo) => ids.has(photo.id))
    }
    if (options.createdAfter !== undefined) {
      photos = photos.filter((photo) => photo.creationTime > options.createdAfter!)
    }
    if (options.createdBefore !== undefined) {
      photos = photos.filter((photo) => photo.creationTime < options.createdBefore!)
    }
    for (const sort of [...options.sortBy].reverse()) {
      const [key, direction] = sort.split(' ')
      const field = key === 'modificationTime' || key === 'default' ? 'creationTime' : key
      if (field === 'creationTime' || field === 'width' || field === 'height') {
        photos = [...photos].sort((a, b) => (direction === 'ASC' ? 1 : -1) * (a[field] - b[field]))
      }
    }
    const start = options.after === undefined ? 0 : photos.findIndex((photo) => photo.id === options.after) + 1
    const page = photos.slice(start, start + options.first)
    return {
      assets: await Promise.all(page.map(asset)),
      endCursor: page.at(-1)?.id ?? options.after ?? '',
      hasNextPage: start + page.length < photos.length,
      totalCount: photos.length,
    }
  },

  async getAssetInfoAsync(id: string) {
    ensurePermission()
    const photo = libraryPhoto(platform(), id)
    if (photo === null) {
      throw new CodedError('E_ASSET_NOT_FOUND', `Asset ${id} not found`)
    }
    return {
      ...(await asset(photo)),
      localUri: (await photoDataUrl(photo)).uri,
      location: photo.location ?? undefined,
      exif: { PixelXDimension: photo.width, PixelYDimension: photo.height, Orientation: 1 },
      isFavorite: photo.favorite,
      isNetworkAsset: false,
      orientation: 0,
    }
  },

  async createAssetAsync(localUri: string, albumId?: string) {
    ensurePermission()
    const photo = await saveToLibrary(platform(), localUri)
    if (albumId) {
      editLibraryAlbum(albumId, { add: [photo.id] })
    }
    emitLibraryChange({ insertedAssets: [photo.id] })
    return asset(photo)
  },

  async saveToLibraryAsync(localUri: string) {
    // Saving needs only add access, which the photo library permission covers here.
    ensurePermission()
    const photo = await saveToLibrary(platform(), localUri)
    emitLibraryChange({ insertedAssets: [photo.id] })
  },

  async deleteAssetsAsync(ids: string[]) {
    ensurePermission()
    deleteFromLibrary(ids)
    emitLibraryChange({ deletedAssets: ids })
    return true
  },

  async setAssetFavoriteAsync(id: string, isFavorite: boolean) {
    ensurePermission()
    setLibraryFavorite(id, isFavorite)
    emitLibraryChange({ updatedAssets: [id] })
  },

  async getAlbumsAsync({ includeSmartAlbums = false }: { includeSmartAlbums?: boolean } = {}) {
    ensurePermission()
    return libraryAlbums(platform())
      .filter((candidate) => includeSmartAlbums || candidate.type === 'album')
      .map(album)
  },

  async getAlbumAsync(title: string) {
    ensurePermission()
    const found = libraryAlbums(platform()).find((candidate) => candidate.title === title)
    return found === undefined ? null : album(found)
  },

  async createAlbumAsync(title: string, assetId?: string, ...rest: unknown[]) {
    ensurePermission()
    const initialUri = rest.find((value): value is string => typeof value === 'string')
    const ids = assetId ? [assetId] : initialUri ? [(await saveToLibrary(platform(), initialUri)).id] : []
    return album(createLibraryAlbum(platform(), title, ids))
  },

  async deleteAlbumsAsync(ids: string[], deleteAssets = false) {
    ensurePermission()
    if (deleteAssets) {
      deleteFromLibrary(ids.flatMap((id) => albumOf(id).assetIds))
    }
    deleteLibraryAlbums(ids)
    return true
  },

  async addAssetsToAlbumAsync(assetIds: string[], albumId: string) {
    ensurePermission()
    editLibraryAlbum(albumId, { add: assetIds })
    return true
  },

  async removeAssetsFromAlbumAsync(assetIds: string[], albumId: string) {
    ensurePermission()
    editLibraryAlbum(albumId, { remove: assetIds })
    return true
  },

  async getMomentsAsync() {
    ensurePermission()
    return []
  },

  async migrateAlbumIfNeededAsync() {},
  async albumNeedsMigrationAsync() {
    return false
  },

  addListener(_eventName: string, listener: (event: unknown) => void) {
    return { remove: onLibraryChange((change) => listener(platform() === 'android' ? {} : change)) }
  },
  removeAllListeners() {},
}
