import { Check, ChevronRight, Copy } from 'lucide-react'
import { type ComponentType, type ReactNode, useRef, useState } from 'react'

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
}: {
  label: string
  value: string
  onChange: (value: string) => void
  multiline?: boolean
  placeholder?: string
}) {
  return multiline ? (
    <textarea className="wsp-input wsp-textarea" aria-label={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
  ) : (
    <input className="wsp-input" aria-label={label} value={value} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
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

/** A small icon-only button. `title` is its tooltip and accessible name. */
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
      <Icon size={13} />
    </button>
  )
}

/** Rows of `ListItem`s, or `empty` when there are none. */
export function List({ children, empty = 'None' }: { children?: ReactNode; empty?: string }) {
  const rows = (Array.isArray(children) ? children.flat() : [children]).filter((child) => child !== null && child !== undefined && child !== false)
  return rows.length === 0 ? <div className="wsp-list-empty">{empty}</div> : <div className="wsp-list">{rows}</div>
}

/** One row: a title, a detail line under it, and actions (`IconButton`s) on the right. */
export function ListItem({
  title,
  detail,
  actions,
  mono = false,
  selected = false,
  onClick,
  indent = 0,
  lead,
}: {
  title: ReactNode
  detail?: ReactNode
  actions?: ReactNode
  /** Monospaced title, for keys, paths and tokens. */
  mono?: boolean
  selected?: boolean
  onClick?: () => void
  /** Nesting depth, for trees. */
  indent?: number
  /** Before the title: an expand chevron or an icon. */
  lead?: ReactNode
}) {
  const className = ['wsp-item', selected ? 'wsp-item-selected' : '', onClick !== undefined ? 'wsp-item-button' : ''].filter(Boolean).join(' ')
  return (
    <div className={className} style={indent > 0 ? { paddingLeft: 8 + indent * 14 } : undefined} onClick={onClick}>
      {lead !== undefined && <span className="wsp-item-lead">{lead}</span>}
      <div className="wsp-item-text">
        <span className={mono ? 'wsp-item-title wsp-mono' : 'wsp-item-title'}>{title}</span>
        {detail !== undefined && detail !== null && detail !== '' && <span className="wsp-item-detail">{detail}</span>}
      </div>
      {actions !== undefined && (
        <span className="wsp-actions" onClick={(event) => event.stopPropagation()}>
          {actions}
        </span>
      )}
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
              <ChevronRight size={12} className={open ? 'wsp-tree-chevron wsp-tree-chevron-open' : 'wsp-tree-chevron'} />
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

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
}) {
  return (
    <input
      className="wsp-input wsp-number"
      type="number"
      aria-label={label}
      title={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(event) => {
        const next = Number(event.target.value)
        if (event.target.value !== '' && Number.isFinite(next)) {
          onChange(next)
        }
      }}
    />
  )
}

/** A value shown in full, monospaced, with a button that copies it to the computer's clipboard. */
export function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="wsp-copyable">
      <span className="wsp-mono wsp-copyable-value">{value}</span>
      <IconButton
        icon={copied ? Check : Copy}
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
export function Thumbnail({ src, label }: { src: string; label: string }) {
  return <img className="wsp-thumbnail" src={src} alt={label} title={label} />
}

/** A button that opens the computer's file chooser and hands over the files picked. */
export function FileButton({
  children,
  onFiles,
  accept,
  multiple = false,
  title,
}: {
  children: ReactNode
  onFiles: (files: File[]) => void
  accept?: string
  multiple?: boolean
  title?: string
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button title={title} onClick={() => input.current?.click()}>
        {children}
      </Button>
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
