import { appendLog, type CapturedPhoto, platform, plugin } from 'web-sim/runtime'
import {
  addPhoto,
  albumNumber,
  createAlbum,
  deleteAlbums,
  deletePhotos,
  editAlbum,
  type LibraryAlbum,
  libraryAlbums as albumsOf,
  type LibraryPhoto,
  libraryPhotos as photosOf,
  photoDataUrl as dataUrlOf,
  photoNumbers,
  setFavorite,
} from './library.ts'
import { INITIAL_PHOTOS, type PhotosState } from './state.ts'

/**
 * The library as the app's modules use it: by the platform's asset and album ids, over the photos plugin's state.
 * What the app changes is logged for the panel.
 */

export type { LibraryAlbum, LibraryPhoto }

const photos = () => plugin<PhotosState>('photos', INITIAL_PHOTOS)

function log(text: string) {
  photos().set({ log: appendLog(photos().get().log, text) })
}

export function libraryPhotos(): LibraryPhoto[] {
  return photosOf(photos().get(), platform())
}

export function libraryPhoto(id: string): LibraryPhoto | null {
  return libraryPhotos().find((photo) => photo.id === id) ?? null
}

export function libraryAlbums(): LibraryAlbum[] {
  return albumsOf(photos().get(), platform())
}

export const photoDataUrl: (photo: LibraryPhoto, options?: { maxSize?: number; quality?: number }) => Promise<CapturedPhoto> = dataUrlOf

/** Saves an image to the library, as the app does, into one of the user's albums if `albumId` names one. */
export async function saveToLibrary(uri: string, albumId?: string): Promise<LibraryPhoto> {
  const album = albumId === undefined ? undefined : albumNumber(photos().get(), platform(), albumId)
  const saved = await addPhoto(photos(), uri, { by: 'app', album })
  const photo = libraryPhotos().find((candidate) => candidate.n === saved.n)!
  log(`Saved ${photo.filename}`)
  return photo
}

export function deleteFromLibrary(ids: string[]): void {
  const ns = photoNumbers(photos().get(), platform(), ids)
  deletePhotos(photos(), ns)
  log(ns.length === 1 ? 'Deleted a photo' : `Deleted ${ns.length} photos`)
}

export function setLibraryFavorite(id: string, favorite: boolean): void {
  const [n] = photoNumbers(photos().get(), platform(), [id])
  if (n !== undefined) {
    setFavorite(photos(), n, favorite)
    log(`${favorite ? 'Favourited' : 'Unfavourited'} ${libraryPhoto(id)?.filename ?? id}`)
  }
}

export function createLibraryAlbum(title: string, assetIds: string[]): LibraryAlbum {
  const album = createAlbum(photos(), title, photoNumbers(photos().get(), platform(), assetIds))
  log(`Created album ${title}`)
  return libraryAlbums().find((candidate) => candidate.n === album.n)!
}

export function deleteLibraryAlbums(ids: string[]): void {
  const state = photos().get()
  const ns = ids.map((id) => albumNumber(state, platform(), id)).filter((n) => n !== undefined)
  const titles = state.albums.filter((album) => ns.includes(album.n)).map((album) => album.title)
  deleteAlbums(photos(), ns)
  if (titles.length > 0) {
    log(`Deleted album ${titles.join(', ')}`)
  }
}

/** Adds photos to, or removes them from, one of the user's albums. The smart albums and folders are made, not kept. */
export function editLibraryAlbum(id: string, change: { add?: string[]; remove?: string[] }): void {
  const state = photos().get()
  const n = albumNumber(state, platform(), id)
  if (n === undefined) {
    return
  }
  editAlbum(photos(), n, { add: photoNumbers(state, platform(), change.add ?? []), remove: photoNumbers(state, platform(), change.remove ?? []) })
  log(`Changed album ${state.albums.find((album) => album.n === n)?.title}`)
}

export type LibraryChange = { hasIncrementalChanges: boolean; insertedAssets?: string[]; deletedAssets?: string[]; updatedAssets?: string[] }

/** The library's changes, from the app or the panel, as the OS reports them. */
export function onLibraryChange(listener: (change: LibraryChange) => void): () => void {
  return photos().watch((next, previous) => {
    if (next.photos === previous.photos) {
      return
    }
    const os = platform()
    const before = new Map(photosOf(previous, os).map((photo) => [photo.id, photo]))
    const after = new Map(photosOf(next, os).map((photo) => [photo.id, photo]))
    const insertedAssets = [...after.keys()].filter((id) => !before.has(id))
    const deletedAssets = [...before.keys()].filter((id) => !after.has(id))
    const updatedAssets = [...after.values()].filter((photo) => before.has(photo.id) && before.get(photo.id)!.favorite !== photo.favorite).map((photo) => photo.id)
    if (insertedAssets.length + deletedAssets.length + updatedAssets.length > 0) {
      listener({ hasIncrementalChanges: true, insertedAssets, deletedAssets, updatedAssets })
    }
  })
}
