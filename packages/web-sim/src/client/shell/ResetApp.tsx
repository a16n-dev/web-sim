import { BroomIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { HostStore } from './host.ts'
import { usePopover } from './popover.ts'

/** The stores the storage plugin's `reset` action clears (`plugins/storage/reset.ts`), as the popover names them. */
const STORES = [
  { id: 'secureStore', label: 'Secure store', detail: 'expo-secure-store' },
  { id: 'files', label: 'Files', detail: 'expo-file-system' },
  { id: 'localStorage', label: 'AsyncStorage', detail: 'and the rest of localStorage, MMKV on web' },
  { id: 'databases', label: 'Databases', detail: "the app's IndexedDB, SQLite on web" },
  { id: 'cookies', label: 'Cookies', detail: 'the cookie jar' },
  { id: 'permissions', label: 'Permissions', detail: 'back to not asked' },
] as const

const CHOICE_KEY = 'web-sim:reset-stores'

function readChoice(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(CHOICE_KEY) ?? 'null') as unknown
    return Array.isArray(saved) ? saved.filter((id) => STORES.some((store) => store.id === id)) : STORES.map((store) => store.id)
  } catch {
    return STORES.map((store) => store.id)
  }
}

/**
 * The toolbar's reset: ticks for what to clear, then the app is stopped, cleared and launched again, as deleting and
 * reinstalling it does. It runs the storage plugin's `reset` action, as `web-sim run storage reset` does, so it is
 * logged the same way. The ticks are remembered.
 */
export function ResetButton({ host }: { host: HostStore }) {
  const { open, setOpen, root } = usePopover()
  const [chosen, setChosen] = useState(readChoice)
  const [busy, setBusy] = useState(false)
  if (!host.plugins.plugins.some((plugin) => plugin.id === 'storage' && plugin.actions?.reset !== undefined)) {
    return null
  }
  const toggle = (id: string, on: boolean) => {
    const next = STORES.map((store) => store.id).filter((store) => (store === id ? on : chosen.includes(store)))
    setChosen(next)
    try {
      localStorage.setItem(CHOICE_KEY, JSON.stringify(next))
    } catch {
      // Storage blocked: kept until the tab closes.
    }
  }
  const reset = async () => {
    setBusy(true)
    try {
      await host.plugins.run('storage', 'reset', chosen.length === STORES.length ? undefined : { only: chosen })
    } finally {
      setBusy(false)
      setOpen(false)
    }
  }
  const label = open ? 'Hide reset' : 'Reset app'
  return (
    <div className="ws-popover-anchor" ref={root}>
      <button type="button" className="ws-icon-button" onClick={() => setOpen(!open)} data-tooltip={label} aria-label={label} aria-pressed={open} aria-expanded={open}>
        <BroomIcon size={16} />
      </button>
      {open && (
        <div className="ws-popover ws-reset" role="dialog" aria-label="Reset app">
          <div className="ws-popover-head">
            <span className="ws-popover-title">Reset app</span>
          </div>
          <div className="ws-reset-stores">
            {STORES.map((store) => (
              <label key={store.id} className="ws-reset-store">
                <input type="checkbox" checked={chosen.includes(store.id)} onChange={(event) => toggle(store.id, event.target.checked)} />
                <span className="ws-reset-text">
                  <span>{store.label}</span>
                  <span className="ws-reset-detail">{store.detail}</span>
                </span>
              </label>
            ))}
          </div>
          <p className="ws-reset-note">The app stops, what's ticked is cleared, and it launches again.</p>
          <button type="button" className="ws-text-button ws-danger-button" disabled={chosen.length === 0 || busy} onClick={() => void reset()}>
            {busy ? 'Resetting…' : 'Reset'}
          </button>
        </div>
      )}
    </div>
  )
}
