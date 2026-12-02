/**
 * The storage panel's view of the app's data. The data itself is too big for state and stays where the overrides
 * keep it (the secure store in localStorage, files in memory and IndexedDB); the state counts changes, so the panel
 * redraws when the app or the CLI changes either.
 */
export type StorageState = {
  secureStore: number
  files: number
}

export const INITIAL_STORAGE: StorageState = { secureStore: 0, files: 0 }
