import { type ComponentType, type ReactNode, useEffect, useRef } from 'react'
import type { LogEntry } from '../runtime/index.ts'

/**
 * Controls for plugin panels, so every panel looks like part of the shell.
 */

export function Field({ label, value, children }: { label: string; value?: ReactNode; children?: ReactNode }) {
  return (
    <div className="wsp-field">
      <div className="wsp-field-head">
        <span className="wsp-label">{label}</span>
        {value !== undefined && <span className="wsp-value">{value}</span>}
      </div>
      {children}
    </div>
  )
}

export function Slider({
  value,
  min = 0,
  max = 1,
  step = 0.01,
  onChange,
  label,
}: {
  value: number
  min?: number
  max?: number
  step?: number
  onChange: (value: number) => void
  label: string
}) {
  return (
    <input
      className="wsp-slider"
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={label}
      title={label}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  )
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="wsp-toggle">
      <span className="wsp-label">{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="wsp-switch" aria-hidden />
    </label>
  )
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <div className="wsp-segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={option.value === value}
          className={option.value === value ? 'wsp-segment wsp-segment-on' : 'wsp-segment'}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  return (
    <select className="wsp-select" value={value} aria-label={label} title={label} onChange={(event) => onChange(event.target.value as T)}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function TextField({
  label,
  value,
  onChange,
  multiline = false,
  placeholder,
  type = 'text',
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  placeholder?: string
  /** An input type for the value: `datetime-local`, `date`, `email`, `tel`, `number`. */
  type?: 'text' | 'datetime-local' | 'date' | 'time' | 'email' | 'tel' | 'number' | 'url'
}) {
  return multiline ? (
    <textarea className="wsp-input wsp-textarea" aria-label={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  ) : (
    <input className="wsp-input" type={type} aria-label={label} title={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  )
}

export function Button({ children, onClick, title, disabled = false }: { children: ReactNode; onClick: () => void; title?: string; disabled?: boolean }) {
  return (
    <button type="button" className="wsp-button" onClick={onClick} title={title} disabled={disabled}>
      {children}
    </button>
  )
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="wsp-row">{children}</div>
}

/** A small button with only an icon; `title` is its tooltip and its accessible name. */
export function IconButton({
  icon: Icon,
  title,
  onClick,
  disabled = false,
}: {
  icon: ComponentType<{ size?: number }>
  title: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button type="button" className="wsp-icon-button" title={title} aria-label={title} disabled={disabled} onClick={onClick}>
      <Icon size={14} />
    </button>
  )
}

/** A button that opens the file chooser. */
export function FileButton({
  children,
  accept,
  multiple = false,
  onFiles,
  title,
}: {
  children: ReactNode
  accept?: string
  multiple?: boolean
  onFiles: (files: File[]) => void
  title?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className="wsp-button" title={title} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          event.target.value = ''
          if (files.length > 0) {
            onFiles(files)
          }
        }}
      />
    </>
  )
}

/** A file's contents as a data URL. */
export function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export type Thumbnail = { id: string; src: string | null; label: string; badge?: string }

/** A grid of square images, each with an optional corner badge and a remove button. */
export function Thumbnails({
  items,
  onRemove,
  removeLabel = 'Remove',
  empty = 'None',
}: {
  items: Thumbnail[]
  onRemove?: (id: string) => void
  removeLabel?: string
  empty?: string
}) {
  if (items.length === 0) {
    return <div className="wsp-empty">{empty}</div>
  }
  return (
    <div className="wsp-thumbnails">
      {items.map((item) => (
        <div key={item.id} className="wsp-thumbnail" title={item.label}>
          {item.src !== null && <img src={item.src} alt={item.label} draggable={false} />}
          {item.badge !== undefined && <span className="wsp-thumbnail-badge">{item.badge}</span>}
          {onRemove !== undefined && (
            <button type="button" className="wsp-thumbnail-remove" title={`${removeLabel} ${item.label}`} aria-label={`${removeLabel} ${item.label}`} onClick={() => onRemove(item.id)}>
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/**
 * A row in a list: a title and a detail line, actions at the end, and what `children` holds (an editor) below it.
 * Pressing the row calls `onPress`.
 */
export function ListItem({
  title,
  detail,
  badge,
  actions,
  onPress,
  selected = false,
  children,
}: {
  title: ReactNode
  detail?: ReactNode
  badge?: string
  actions?: ReactNode
  onPress?: () => void
  selected?: boolean
  children?: ReactNode
}) {
  const item = useRef<HTMLDivElement>(null)
  const open = children !== undefined && children !== false && children !== null
  // An item opened in a scrolling list scrolls into view, editor and all.
  useEffect(() => {
    if (open) {
      item.current?.scrollIntoView({ block: 'nearest' })
    }
  }, [open])
  return (
    <div ref={item} className={selected ? 'wsp-item wsp-item-selected' : 'wsp-item'}>
      <div className="wsp-item-row">
        <button type="button" className="wsp-item-main" onClick={onPress} disabled={onPress === undefined} aria-expanded={onPress === undefined ? undefined : selected}>
          <span className="wsp-item-title">
            {title}
            {badge !== undefined && <span className="wsp-badge">{badge}</span>}
          </span>
          {detail !== undefined && <span className="wsp-item-detail">{detail}</span>}
        </button>
        {actions !== undefined && <span className="wsp-item-actions">{actions}</span>}
      </div>
      {open && <div className="wsp-item-body">{children}</div>}
    </div>
  )
}

export function List({ children, empty = 'None' }: { children: ReactNode; empty?: string }) {
  const hasItems = Array.isArray(children) ? children.flat().some((child) => child !== null && child !== false && child !== undefined) : children !== null && children !== false && children !== undefined
  return <div className="wsp-list">{hasItems ? children : <div className="wsp-empty">{empty}</div>}</div>
}

/** What happened, newest first, with the time of each. */
export function Log({ entries, empty = 'None' }: { entries: LogEntry[]; empty?: string }) {
  if (entries.length === 0) {
    return <div className="wsp-empty">{empty}</div>
  }
  return (
    <ol className="wsp-log">
      {[...entries].reverse().map((entry, index) => (
        <li key={`${entry.time}-${index}`}>
          <time>{new Date(entry.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</time>
          <span>{entry.text}</span>
        </li>
      ))}
    </ol>
  )
}
