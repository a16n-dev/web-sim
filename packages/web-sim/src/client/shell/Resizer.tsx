import { type PointerEvent as ReactPointerEvent, useEffect, useState } from 'react'

type Size = { width: number; height: number }

type Axis = 'x' | 'y' | 'xy'

/**
 * Handles on a resizable device's right edge, bottom edge and corner, as Chrome's responsive mode has. The device
 * stays centred, so an edge moves half as far as the size changes: a drag of one point grows it by two, and the edge
 * stays under the pointer. `scale` is the device's drawn scale, held still by the caller while a drag lasts.
 */
export function ResizeHandles({
  size,
  scale,
  slot,
  onResize,
  onDragChange,
}: {
  /** The screen's size as drawn, in the current orientation. */
  size: Size
  scale: number
  /** The scaled device's box. */
  slot: Size
  onResize: (size: Size) => void
  onDragChange: (dragging: boolean) => void
}) {
  const start = (axis: Axis) => (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    handle.dataset.dragging = ''
    const origin = { x: event.clientX, y: event.clientY, ...size }
    onDragChange(true)
    const move = (moved: PointerEvent) => {
      onResize({
        width: axis === 'y' ? origin.width : origin.width + ((moved.clientX - origin.x) * 2) / scale,
        height: axis === 'x' ? origin.height : origin.height + ((moved.clientY - origin.y) * 2) / scale,
      })
    }
    const end = () => {
      delete handle.dataset.dragging
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      onDragChange(false)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }
  return (
    <>
      <div className="ws-resize ws-resize-x" style={{ left: slot.width + 4, height: slot.height }} onPointerDown={start('x')} aria-label="Resize width" data-tooltip="Resize" data-tooltip-side="right" />
      <div className="ws-resize ws-resize-y" style={{ top: slot.height + 4, width: slot.width }} onPointerDown={start('y')} aria-label="Resize height" data-tooltip="Resize" />
      <div className="ws-resize ws-resize-xy" style={{ left: slot.width + 2, top: slot.height + 2 }} onPointerDown={start('xy')} aria-label="Resize" data-tooltip="Resize" data-tooltip-side="right" />
    </>
  )
}

/** The screen's width and height as fields in the toolbar, applied on Enter or when a field loses focus. */
export function SizeFields({ size, onResize }: { size: Size; onResize: (size: Size) => void }) {
  return (
    <span className="ws-size-fields">
      <SizeField label="Width" value={size.width} onCommit={(width) => onResize({ ...size, width })} />
      <span className="ws-size-times">×</span>
      <SizeField label="Height" value={size.height} onCommit={(height) => onResize({ ...size, height })} />
    </span>
  )
}

function SizeField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const number = Number(text)
    if (Number.isFinite(number) && number > 0) {
      onCommit(number)
    } else {
      setText(String(value))
    }
  }
  return (
    <input
      className="ws-size-field"
      inputMode="numeric"
      aria-label={label}
      data-tooltip={label}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          commit()
        } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          onCommit(value + (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1))
        }
      }}
    />
  )
}
