/**
 * A small dataset a simulated module keeps for the app, such as contacts or calendar events: built-in records, plus
 * the changes made to them. The built-in records are made fresh on every read, so ones dated relative to today stay
 * current; only the changes are stored, wherever `storage` keeps them (a plugin's state).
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

/** The changes to the built-in records: replaced or added records, removed ids, and the order records were added in. */
export type RecordChanges<T> = { put: Record<string, T>; removed: string[]; order: string[] }

export function noRecordChanges<T>(): RecordChanges<T> {
  return { put: {}, removed: [], order: [] }
}

export type RecordStorage<T> = { read(): RecordChanges<T> | undefined; write(changes: RecordChanges<T>): void }

export function simRecords<T extends { id: string }>(builtIn: () => T[], storage: RecordStorage<T>): SimRecords<T> {
  // A copy, so changes are made to it and written back whole, never to the stored state in place.
  const read = (): RecordChanges<T> => {
    const stored = storage.read()
    return stored === undefined ? noRecordChanges<T>() : (JSON.parse(JSON.stringify(stored)) as RecordChanges<T>)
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
      storage.write(changes)
      return record
    },
    remove(id) {
      const changes = read()
      delete changes.put[id]
      changes.order = changes.order.filter((other) => other !== id)
      if (!changes.removed.includes(id)) {
        changes.removed.push(id)
      }
      storage.write(changes)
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
      storage.write(noRecordChanges<T>())
    },
  }
}
