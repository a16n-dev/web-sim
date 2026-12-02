import { CaretRightIcon, CheckIcon, CopyIcon } from '@phosphor-icons/react'
import { type ComponentType, type ReactNode, useEffect, useRef, useState } from 'react'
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
      data-tooltip={label}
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
    <select className="wsp-select" value={value} aria-label={label} onChange={(event) => onChange(event.target.value as T)}>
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
    <input className="wsp-input" type={type} aria-label={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  )
}

export function Button({
  children,
  onClick,
  title,
  pressed,
  disabled = false,
}: {
  children: ReactNode
  onClick: () => void
  title?: string
  pressed?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={pressed === true ? 'wsp-button wsp-button-on' : 'wsp-button'}
      onClick={onClick}
      data-tooltip={title}
      aria-pressed={pressed}
      disabled={disabled}
    >
      {children}
    </button>
  )
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="wsp-row">{children}</div>
}

/**
 * A number typed in. It commits on Enter or when it loses focus, so a half-typed value ("-", "37.") never reaches the
 * state; anything that doesn't parse goes back to the current value.
 */
export function NumberField({
  label,
  value,
  onChange,
  unit,
  digits,
  min,
  max,
  step = 1,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  /** What the arrow keys add or take away. */
  step?: number
  /** Shown after the field. */
  unit?: string
  /** Decimal places shown. */
  digits?: number
}) {
  const shown = digits === undefined ? String(value) : value.toFixed(digits)
  const [text, setText] = useState(shown)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    if (!editing) {
      setText(shown)
    }
  }, [shown, editing])
  const clamp = (number: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, number))
  const commit = () => {
    setEditing(false)
    const parsed = clamp(Number(text))
    if (text.trim() !== '' && Number.isFinite(parsed) && parsed !== value) {
      onChange(parsed)
    } else {
      setText(shown)
    }
  }
  return (
    <label className="wsp-number">
      <span className="wsp-label">{label}</span>
      <input
        className="wsp-input"
        inputMode="decimal"
        aria-label={label}
        value={text}
        onFocus={() => setEditing(true)}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur()
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            const next = clamp(value + (event.key === 'ArrowUp' ? step : -step))
            setText(String(next))
            onChange(next)
          }
        }}
      />
      {unit !== undefined && <span className="wsp-unit">{unit}</span>}
    </label>
  )
}

/** A bar filled from 0 to 1. */
export function Progress({ label, value }: { label: string; value: number }) {
  return (
    <div className="wsp-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value}>
      <div className="wsp-progress-fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  )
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
    <button type="button" className="wsp-icon-button" data-tooltip={title} aria-label={title} disabled={disabled} onClick={onClick}>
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
      <button type="button" className="wsp-button" data-tooltip={title} onClick={() => input.current?.click()}>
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
        <div key={item.id} className="wsp-thumbnail" data-tooltip={item.label}>
          {item.src !== null && <img src={item.src} alt={item.label} draggable={false} />}
          {item.badge !== undefined && <span className="wsp-thumbnail-badge">{item.badge}</span>}
          {onRemove !== undefined && (
            <button type="button" className="wsp-thumbnail-remove" data-tooltip={`${removeLabel} ${item.label}`} aria-label={`${removeLabel} ${item.label}`} onClick={() => onRemove(item.id)}>
              ×
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/** Live values, label beside value, in a compact grid of one or two columns. */
export function Readout({ rows, columns = 1 }: { rows: [label: string, value: ReactNode][]; columns?: 1 | 2 }) {
  return (
    <dl className={columns === 2 ? 'wsp-readout wsp-readout-2' : 'wsp-readout'}>
      {rows.map(([label, value]) => (
        <div key={label} className="wsp-readout-row">
          <dt className="wsp-label">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * A row in a list: a title and a detail line, actions at the end, and what `children` holds (an editor) below it.
 * Pressing the row calls `onPress`.
 */
/**
 * A row in a list: a title and a detail line, actions at the end, and what `children` holds (an editor) below it.
 * Pressing the row calls `onPress`. `lead` goes before the title (a chevron, an icon), `indent` nests it (trees), and
 * `mono` sets the title in monospace (keys, paths, tokens).
 */
export function ListItem({
  title,
  detail,
  badge,
  actions,
  onPress,
  onClick,
  selected = false,
  mono = false,
  indent = 0,
  lead,
  children,
}: {
  title: ReactNode
  detail?: ReactNode
  badge?: string
  actions?: ReactNode
  onPress?: () => void
  /** The same as `onPress`. */
  onClick?: () => void
  selected?: boolean
  mono?: boolean
  indent?: number
  lead?: ReactNode
  children?: ReactNode
}) {
  const press = onPress ?? onClick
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
        <button
          type="button"
          className="wsp-item-main"
          onClick={press}
          disabled={press === undefined}
          aria-expanded={press === undefined || !open ? undefined : true}
          style={indent > 0 ? { paddingLeft: 6 + indent * 14 } : undefined}
        >
          {lead !== undefined && <span className="wsp-item-lead">{lead}</span>}
          <span className="wsp-item-text">
            <span className={mono ? 'wsp-item-title wsp-mono' : 'wsp-item-title'}>
              {title}
              {badge !== undefined && <span className="wsp-badge">{badge}</span>}
            </span>
            {detail !== undefined && detail !== null && detail !== '' && <span className="wsp-item-detail">{detail}</span>}
          </span>
        </button>
        {actions !== undefined && <span className="wsp-item-actions">{actions}</span>}
      </div>
      {open && <div className="wsp-item-body">{children}</div>}
    </div>
  )
}

export function List({ children, empty = 'None' }: { children?: ReactNode; empty?: string }) {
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

/** A titled group inside a panel, with optional controls on the right of its title. */
export function Section({ title, actions, children }: { title: string; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="wsp-section">
      <div className="wsp-section-head">
        <span className="wsp-section-title">{title}</span>
        {actions !== undefined && <span className="wsp-actions">{actions}</span>}
      </div>
      {children}
    </div>
  )
}

export type TreeNode = {
  id: string
  label: string
  detail?: ReactNode
  /** Present on folders, even when empty. */
  children?: TreeNode[]
}

/**
 * A tree of folders and leaves, folders expandable. `actions` draws a row's buttons; `onSelect` hears a press on a
 * row.
 */
export function Tree({
  nodes,
  selected,
  onSelect,
  actions,
  defaultExpanded = [],
  empty,
}: {
  nodes: TreeNode[]
  selected?: string | null
  onSelect?: (node: TreeNode) => void
  actions?: (node: TreeNode) => ReactNode
  defaultExpanded?: string[]
  empty?: string
}) {
  const [expanded, setExpanded] = useState<string[]>(defaultExpanded)
  const toggle = (id: string) => setExpanded((current) => (current.includes(id) ? current.filter((other) => other !== id) : [...current, id]))
  const rows: ReactNode[] = []
  const walk = (list: TreeNode[], depth: number) => {
    for (const node of list) {
      const folder = node.children !== undefined
      const open = folder && expanded.includes(node.id)
      rows.push(
        <ListItem
          key={node.id}
          mono
          indent={depth}
          title={node.label}
          detail={node.detail}
          selected={selected === node.id}
          lead={
            folder ? (
              <CaretRightIcon size={12} className={open ? 'wsp-tree-chevron wsp-tree-chevron-open' : 'wsp-tree-chevron'} />
            ) : (
              <span className="wsp-tree-leaf" />
            )
          }
          onClick={() => {
            if (folder) {
              toggle(node.id)
            }
            onSelect?.(node)
          }}
          actions={actions?.(node)}
        />,
      )
      if (open) {
        walk(node.children!, depth + 1)
      }
    }
  }
  walk(nodes, 0)
  return <List empty={empty}>{rows}</List>
}

/** A value shown in full, monospaced, with a button that copies it to the computer's clipboard. */
export function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="wsp-copyable">
      <span className="wsp-mono wsp-copyable-value">{value}</span>
      <IconButton
        icon={copied ? CheckIcon : CopyIcon}
        title={copied ? 'Copied' : `Copy ${label}`}
        onClick={() => {
          void navigator.clipboard.writeText(value).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          })
        }}
      />
    </div>
  )
}

/** Text shown as it is, monospaced and scrollable: a file's contents, a payload. */
export function CodeBlock({ children }: { children: string }) {
  return <pre className="wsp-code">{children}</pre>
}

/** An image, fitted to the panel's width. */
export function ImagePreview({ src, label }: { src: string; label: string }) {
  return <img className="wsp-image" src={src} alt={label} />
}
