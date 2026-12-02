/**
 * A small dataset a simulated module keeps for the app, such as contacts or calendar events: built-in records, plus
 * the app's changes to them, kept in localStorage under `web-sim:<key>`. The built-in records are made fresh on
 * every read, so ones dated relative to today stay current; only the changes are stored.
 */
export type SimRecords<T extends { id: string }> = {
  all(): T[]
  get(id: string): T | null
  /** Adds or replaces a record. */
  put(record: T): T
  remove(id: string): void
  /** An id no record has yet. */
  newId(prefix?: string): string
  /** Back to the built-in records. */
  reset(): void
}

type Changes<T> = { put: Record<string, T>; removed: string[]; order: string[] }

export function simRecords<T extends { id: string }>(key: string, builtIn: () => T[]): SimRecords<T> {
  const storageKey = `web-sim:${key}`
  const read = (): Changes<T> => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw !== null) {
        return JSON.parse(raw) as Changes<T>
      }
    } catch {
      // Unreadable: start over.
    }
    return { put: {}, removed: [], order: [] }
  }
  const write = (changes: Changes<T>) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(changes))
    } catch {
      // Storage full or blocked: the change is lost on reload.
    }
  }
  const all = (): T[] => {
    const changes = read()
    const removed = new Set(changes.removed)
    const base = builtIn()
    const baseIds = new Set(base.map((record) => record.id))
    const merged = base.filter((record) => !removed.has(record.id)).map((record) => changes.put[record.id] ?? record)
    const added = changes.order.filter((id) => !baseIds.has(id) && !removed.has(id) && changes.put[id] !== undefined)
    return [...merged, ...added.map((id) => changes.put[id])]
  }
  return {
    all,
    get: (id) => all().find((record) => record.id === id) ?? null,
    put(record) {
      const changes = read()
      changes.put[record.id] = record
      changes.removed = changes.removed.filter((id) => id !== record.id)
      if (!changes.order.includes(record.id)) {
        changes.order.push(record.id)
      }
      write(changes)
      return record
    },
    remove(id) {
      const changes = read()
      delete changes.put[id]
      changes.order = changes.order.filter((other) => other !== id)
      if (!changes.removed.includes(id)) {
        changes.removed.push(id)
      }
      write(changes)
    },
    newId(prefix = '') {
      const ids = new Set([...builtIn().map((record) => record.id), ...Object.keys(read().put)])
      let n = ids.size + 1
      while (ids.has(`${prefix}${n}`)) {
        n++
      }
      return `${prefix}${n}`
    },
    reset() {
      try {
        localStorage.removeItem(storageKey)
      } catch {
        // Nothing to reset.
      }
    },
  }
}
