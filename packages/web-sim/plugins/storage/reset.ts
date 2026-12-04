import { getHost, plugin } from 'web-sim/runtime'
import { clearFiles, descendants, isFile, roots, store } from './files.ts'
import { clearItems, listItems } from './secure.ts'
import { INITIAL_STORAGE, type StorageState } from './state.ts'

/**
 * Resetting the app, as deleting and reinstalling it does, one store at a time.
 *
 * The app's frame shares the shell's origin, so what the app keeps in the browser (AsyncStorage and MMKV's web builds
 * in localStorage, databases in IndexedDB) sits beside web-sim's own. web-sim's own names start with `web-sim`
 * (`web-sim:state`, `web-sim:secure-store:…`, `web-sim-photos`); everything else is the app's.
 */
export const STORES = ['secureStore', 'files', 'localStorage', 'databases', 'cookies', 'permissions'] as const
export type Store = (typeof STORES)[number]

const OWN = /^web-sim[:-]/

/** The app's own keys in a Storage (localStorage, sessionStorage), web-sim's left out. */
export function appKeys(storage: Storage): string[] {
  const keys: string[] = []
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (key !== null && !OWN.test(key)) {
      keys.push(key)
    }
  }
  return keys.sort()
}

/** Tells the panel the app's localStorage changed, for changes made from the shell (the app's fire `storage` events). */
export function localStorageChanged(): void {
  const storage = plugin<StorageState>('storage', INITIAL_STORAGE)
  storage.set({ localStorage: storage.get().localStorage + 1 })
}

async function appDatabases(): Promise<string[]> {
  const databases = await indexedDB.databases()
  return databases.map((database) => database.name ?? '').filter((name) => name !== '' && !OWN.test(name))
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name)
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
    // Blocked: something still has it open. The app is stopped, so it won't be for long; it goes when they close.
    setTimeout(resolve, 2000)
  })
}

/** Which stores: all of them, or `{"only": [...]}`. `asyncStorage` is another name for `localStorage`. */
export function parseStores(args: unknown): Store[] {
  const only = (args as { only?: unknown } | undefined)?.only
  if (only === undefined) {
    return [...STORES]
  }
  if (!Array.isArray(only)) {
    throw new Error(`"only" must be a list of: ${STORES.join(', ')}`)
  }
  return only.map((name) => {
    const store = name === 'asyncStorage' ? 'localStorage' : name
    if (!STORES.includes(store as Store)) {
      throw new Error(`No store '${String(name)}'. Stores: ${STORES.join(', ')}`)
    }
    return store as Store
  })
}

export type ResetResult = {
  secureStore?: number
  files?: number
  localStorage?: number
  databases?: string[]
  /** Null when the dev server keeps no cookie jar (`proxy: false`). */
  cookies?: number | null
  permissions?: true
}

/** Stops the app, clears the stores, and launches it again. Returns what each store held. */
export async function resetApp(stores: Store[]): Promise<ResetResult> {
  const result: ResetResult = {}
  const host = getHost()
  const work = async () => {
    if (stores.includes('secureStore')) {
      result.secureStore = listItems().length
      clearItems()
    }
    if (stores.includes('files')) {
      await store().ready
      const { document, cache } = roots()
      result.files = [...descendants(document), ...descendants(cache)].filter(isFile).length
      clearFiles()
    }
    if (stores.includes('localStorage')) {
      const local = appKeys(localStorage)
      local.forEach((key) => localStorage.removeItem(key))
      appKeys(sessionStorage).forEach((key) => sessionStorage.removeItem(key))
      result.localStorage = local.length
      localStorageChanged()
    }
    if (stores.includes('databases')) {
      const names = await appDatabases()
      await Promise.all(names.map(deleteDatabase))
      result.databases = names
    }
    if (stores.includes('cookies')) {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}__web-sim/cookies`, { method: 'DELETE' })
        result.cookies = response.ok ? ((await response.json()) as { cleared: number }).cleared : null
      } catch {
        result.cookies = null
      }
    }
    if (stores.includes('permissions')) {
      host.resetPermissions?.()
      result.permissions = true
    }
  }
  await (host.relaunch?.(work) ?? work())
  return result
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`

/** One line for the log: `Reset app: 2 secure items, 5 localStorage keys, permissions`. */
export function describeReset(result: ResetResult): string {
  const parts = [
    result.secureStore !== undefined && plural(result.secureStore, 'secure item'),
    result.files !== undefined && plural(result.files, 'file'),
    result.localStorage !== undefined && plural(result.localStorage, 'localStorage key'),
    result.databases !== undefined && plural(result.databases.length, 'database'),
    result.cookies !== undefined && (result.cookies === null ? 'no cookie jar' : plural(result.cookies, 'cookie')),
    result.permissions && 'permissions',
  ].filter((part): part is string => typeof part === 'string')
  return `Reset app: ${parts.length > 0 ? parts.join(', ') : 'nothing'}`
}
