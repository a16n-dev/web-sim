/**
 * The storage panel's view of the app's data. The data itself is too big for state and stays where the overrides
 * keep it (the secure store and the app's own keys in localStorage, files in memory and IndexedDB); the state counts changes, so the panel
 * redraws when the app or the CLI changes either.
 */
export type StorageState = {
  secureStore: number
  files: number
  /** The app's localStorage: AsyncStorage's and MMKV's web builds keep their keys there. */
  localStorage: number
}

export const INITIAL_STORAGE: StorageState = { secureStore: 0, files: 0, localStorage: 0 }
