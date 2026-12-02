import { app, plugin } from 'web-sim/runtime'
import { INITIAL_STORAGE, type StorageState } from './state.ts'

/**
 * The keychain (iOS) or encrypted shared preferences (Android), kept in localStorage under
 * `web-sim:secure-store:<app slug>:`, then the keychain service and a colon when one is given, then the key. Keys
 * hold only letters, digits, `.`, `-` and `_`, as expo-secure-store requires, so the colon tells the service apart.
 * Shared by the override and the storage panel.
 */
export type SecureItem = { key: string; service: string | null; value: string; requireAuthentication: boolean }

function prefix(): string {
  return `web-sim:secure-store:${app().slug}:`
}

function storageKey(key: string, service: string | null | undefined): string {
  return `${prefix()}${service ? `${service}:` : ''}${key}`
}

function changed(): void {
  const storage = plugin<StorageState>('storage', INITIAL_STORAGE)
  storage.set({ secureStore: storage.get().secureStore + 1 })
}

export function readItem(key: string, service?: string | null): SecureItem | null {
  const raw = localStorage.getItem(storageKey(key, service))
  if (raw === null) {
    return null
  }
  try {
    const item = JSON.parse(raw) as { value: string; requireAuthentication?: boolean }
    return { key, service: service ?? null, value: item.value, requireAuthentication: item.requireAuthentication === true }
  } catch {
    return { key, service: service ?? null, value: raw, requireAuthentication: false }
  }
}

export function writeItem(key: string, value: string, options: { service?: string | null; requireAuthentication?: boolean } = {}): void {
  localStorage.setItem(storageKey(key, options.service), JSON.stringify(options.requireAuthentication ? { value, requireAuthentication: true } : { value }))
  changed()
}

export function deleteItem(key: string, service?: string | null): void {
  localStorage.removeItem(storageKey(key, service))
  changed()
}

/** Every item the app has stored, by service then key. */
export function listItems(): SecureItem[] {
  const items: SecureItem[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i)
    if (name === null || !name.startsWith(prefix())) {
      continue
    }
    const rest = name.slice(prefix().length)
    const colon = rest.lastIndexOf(':')
    const item = colon === -1 ? readItem(rest) : readItem(rest.slice(colon + 1), rest.slice(0, colon))
    if (item !== null) {
      items.push(item)
    }
  }
  return items.sort((a, b) => (a.service ?? '').localeCompare(b.service ?? '') || a.key.localeCompare(b.key))
}

export function clearItems(): void {
  for (const item of listItems()) {
    localStorage.removeItem(storageKey(item.key, item.service))
  }
  changed()
}
