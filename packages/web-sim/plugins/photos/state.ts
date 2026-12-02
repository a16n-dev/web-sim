import type { LogEntry } from '../../src/runtime/index.ts'
import type { SceneKind } from './samples.ts'

/**
 * A photo in the library. Its `n` is its number, from which each platform's asset id is made. The images of added
 * photos are kept in IndexedDB under that number, out of the state.
 */
export type StoredPhoto = {
  n: number
  width: number
  height: number
  /** When it was taken, in milliseconds since the epoch; null for a sample, dated `ago` before the last whole hour. */
  time: number | null
  ago: number
  favorite: boolean
  location: { latitude: number; longitude: number } | null
  /** A drawn sample, or an image added by the app or the panel. */
  source: { kind: 'sample'; scene: SceneKind; seed: number } | { kind: 'added'; by: 'app' | 'panel'; filename: string }
}

/** An album of the user's. The smart albums and Android's folders are made from the photos. */
export type StoredAlbum = { n: number; title: string; photos: number[] }

export type PhotosState = {
  photos: StoredPhoto[]
  albums: StoredAlbum[]
  /** The next number for a photo or album. */
  next: number
  /** What the app saved, deleted and changed. */
  log: LogEntry[]
}

const PLACES = [
  { latitude: 37.8199, longitude: -122.4783 },
  { latitude: 36.2704, longitude: -121.8081 },
  { latitude: 37.7456, longitude: -119.5936 },
  { latitude: 37.7749, longitude: -122.4194 },
]

type SampleSpec = [scene: SceneKind, seed: number, portrait: boolean, daysAgo: number, favorite: boolean, place: number | null]

const SAMPLES: SampleSpec[] = [
  ['mountains', 11, false, 0, false, 2],
  ['coffee', 4, true, 0, false, null],
  ['beach', 7, true, 1, true, 1],
  ['city', 3, true, 2, false, 3],
  ['salad', 9, false, 3, false, null],
  ['forest', 5, true, 4, false, 2],
  ['aurora', 2, false, 6, true, null],
  ['lake', 8, false, 8, false, 2],
  ['dunes', 6, true, 11, false, null],
  ['bokeh', 12, true, 13, false, null],
  ['mountains', 21, true, 16, false, 2],
  ['beach', 17, false, 19, false, 0],
  ['coffee', 14, false, 23, false, null],
  ['city', 13, false, 27, true, 3],
  ['forest', 15, false, 31, false, null],
  ['salad', 19, true, 36, false, null],
  ['lake', 18, true, 42, false, null],
  ['aurora', 22, true, 50, false, null],
]

const samples: StoredPhoto[] = SAMPLES.map(([scene, seed, portrait, daysAgo, favorite, place], n) => ({
  n,
  width: portrait ? 1200 : 1600,
  height: portrait ? 1600 : 1200,
  time: null,
  // A little earlier for each sample, so they sort the same way every time.
  ago: daysAgo * 86_400_000 + n * 7 * 60_000,
  favorite,
  location: place === null ? null : PLACES[place],
  source: { kind: 'sample', scene, seed },
}))

const FOOD = ['salad', 'coffee']
const TRAVEL = ['mountains', 'lake', 'beach', 'city', 'aurora', 'dunes']
const inScenes = (scenes: string[]) => samples.filter((photo) => photo.source.kind === 'sample' && scenes.includes(photo.source.scene)).map((photo) => photo.n)

export const INITIAL_PHOTOS: PhotosState = {
  photos: samples,
  // 1 and 2 are iOS's Recents and Favorites.
  albums: [
    { n: 3, title: 'Food', photos: inScenes(FOOD) },
    { n: 4, title: 'Travel', photos: inScenes(TRAVEL) },
  ],
  next: 100,
  log: [],
}
