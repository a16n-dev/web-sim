import type { ReactNode } from 'react'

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

export function Button({ children, onClick, title }: { children: ReactNode; onClick: () => void; title?: string }) {
  return (
    <button type="button" className="wsp-button" onClick={onClick} title={title}>
      {children}
    </button>
  )
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="wsp-row">{children}</div>
}
