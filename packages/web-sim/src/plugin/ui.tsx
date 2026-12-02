import { type ReactNode, useEffect, useState } from 'react'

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

export function Button({ children, onClick, title, pressed }: { children: ReactNode; onClick: () => void; title?: string; pressed?: boolean }) {
  return (
    <button type="button" className={pressed === true ? 'wsp-button wsp-button-on' : 'wsp-button'} onClick={onClick} title={title} aria-pressed={pressed}>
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
}: {
  label: string
  value: number
  onChange: (value: number) => void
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
  const commit = () => {
    setEditing(false)
    const parsed = Number(text)
    if (text.trim() !== '' && Number.isFinite(parsed) && parsed !== value) {
      onChange(parsed)
    } else {
      setText(shown)
    }
  }
  return (
    <label className="wsp-number" title={label}>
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
    <div className="wsp-progress" role="progressbar" aria-label={label} title={label} aria-valuemin={0} aria-valuemax={1} aria-valuenow={value}>
      <div className="wsp-progress-fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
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
