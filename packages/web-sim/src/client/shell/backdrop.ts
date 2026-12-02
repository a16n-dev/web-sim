import { type RefObject, useEffect, useState } from 'react'

/** How often the content under a bar is looked at again. */
const SAMPLE_MS = 300

/**
 * Relative luminance (0 to 1) past which the content counts as light. There are two, so content near the middle
 * doesn't flip the indicator back and forth.
 */
const TO_DARK = 0.25
const TO_LIGHT = 0.15

type Rgba = [r: number, g: number, b: number, a: number]

/** Where to look, as fractions of the target's box: across its middle, unless the caller says. */
const ACROSS: ReadonlyArray<readonly [x: number, y: number]> = [
  [0.2, 0.5],
  [0.5, 0.5],
  [0.8, 0.5],
]

/**
 * The colour iOS gives the home indicator, and the status bar in its default style: dark over light content, light
 * over dark, as the content under it changes. Reads what is drawn at `points` of `target` a few times a second: the shell's own UI over the app
 * (the keyboard, sheets), then the app's elements, then the screen. Each layer's background colour counts as far as it
 * is opaque; an image counts by its average colour once it has been read. Content it can't read (a cross-origin image,
 * a canvas) leaves the colour as it was.
 *
 * `null` when there is nothing to follow (not enabled, or nothing read yet), so the caller falls back to the
 * appearance's colour.
 */
export function useBackdropTone(
  target: RefObject<HTMLElement | null>,
  enabled: boolean,
  base: string,
  points: ReadonlyArray<readonly [x: number, y: number]> = ACROSS,
): 'light' | 'dark' | null {
  const [tone, setTone] = useState<'light' | 'dark' | null>(null)
  useEffect(() => {
    if (!enabled) {
      setTone(null)
      return
    }
    let current: 'light' | 'dark' | null = null
    const sample = () => {
      const element = target.current
      if (element === null) {
        return
      }
      const rect = element.getBoundingClientRect()
      if (rect.width === 0) {
        return
      }
      const values = points
        .map(([x, y]) => luminanceAt(element.ownerDocument, rect.left + rect.width * x, rect.top + rect.height * y, base)).filter((value): value is number => value !== null)
      if (values.length === 0) {
        return
      }
      const luminance = values.reduce((sum, value) => sum + value, 0) / values.length
      // Content colour: dark on light content.
      const next = current === null ? (luminance > (TO_DARK + TO_LIGHT) / 2 ? 'dark' : 'light') : current === 'light' ? (luminance > TO_DARK ? 'dark' : 'light') : luminance < TO_LIGHT ? 'light' : 'dark'
      if (next !== current) {
        current = next
        setTone(next)
      }
    }
    sample()
    const timer = setInterval(sample, SAMPLE_MS)
    return () => clearInterval(timer)
  }, [target, enabled, base, points])
  return tone
}

/** The luminance of what is drawn at a point of `doc`, through the app's frame, over `base`; null if unreadable. */
function luminanceAt(doc: Document, x: number, y: number, base: string): number | null {
  const layers: Rgba[] = []
  if (!collect(doc, x, y, layers)) {
    return null
  }
  layers.push(parseColor(base) ?? [255, 255, 255, 1])
  // Front to back: each layer shows through what is left uncovered above it.
  let left = 1
  const color = [0, 0, 0]
  for (const [r, g, b, a] of layers) {
    const share = left * a
    color[0] += r * share
    color[1] += g * share
    color[2] += b * share
    left -= share
    if (left < 0.02) {
      break
    }
  }
  return luminance(color[0], color[1], color[2])
}

/** Adds the colours drawn at a point, topmost first, until one is opaque. False when something can't be read. */
function collect(doc: Document, x: number, y: number, layers: Rgba[]): boolean {
  for (const element of doc.elementsFromPoint(x, y)) {
    if (element instanceof (doc.defaultView?.HTMLIFrameElement ?? HTMLIFrameElement)) {
      let inner: Document | null = null
      try {
        inner = element.contentDocument
      } catch {
        return false
      }
      if (inner === null) {
        return false
      }
      const rect = element.getBoundingClientRect()
      const scale = element.offsetWidth > 0 ? rect.width / element.offsetWidth : 1
      if (!collect(inner, (x - rect.left) / scale, (y - rect.top) / scale, layers)) {
        return false
      }
      if (opaque(layers)) {
        return true
      }
      continue
    }
    const style = doc.defaultView?.getComputedStyle(element)
    if (style === undefined) {
      continue
    }
    const image = imageOf(element, style)
    if (image !== null) {
      const average = averageColor(image)
      if (average === undefined) {
        return false
      }
      if (average !== null) {
        layers.push(average)
        return true
      }
    }
    const background = parseColor(style.backgroundColor)
    if (background !== null && background[3] > 0) {
      const opacity = Number(style.opacity)
      layers.push([background[0], background[1], background[2], background[3] * (Number.isFinite(opacity) ? opacity : 1)])
      if (opaque(layers)) {
        return true
      }
    }
  }
  return true
}

function opaque(layers: Rgba[]): boolean {
  return layers.some((layer) => layer[3] >= 0.98)
}

/** The image an element draws: an `<img>`'s source, or a CSS background image's first URL. */
function imageOf(element: Element, style: CSSStyleDeclaration): string | null {
  if (element.tagName === 'IMG') {
    const source = (element as HTMLImageElement).currentSrc || (element as HTMLImageElement).src
    return source === '' ? null : source
  }
  const match = /url\(["']?([^"')]+)["']?\)/.exec(style.backgroundImage)
  return match === null ? null : new URL(match[1], element.ownerDocument.baseURI).href
}

/** Images' average colours, by URL: null while loading or for one that can't be read (cross-origin). */
const averages = new Map<string, Rgba | null | 'loading'>()

/** An image's average colour; null to skip it (unreadable), undefined while it loads. */
function averageColor(url: string): Rgba | null | undefined {
  const known = averages.get(url)
  if (known === 'loading') {
    return undefined
  }
  if (known !== undefined) {
    return known
  }
  averages.set(url, 'loading')
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.onload = () => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = 8
      canvas.height = 8
      const context = canvas.getContext('2d', { willReadFrequently: true })
      if (context === null) {
        averages.set(url, null)
        return
      }
      context.drawImage(image, 0, 0, 8, 8)
      const data = context.getImageData(0, 0, 8, 8).data
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      for (let index = 0; index < data.length; index += 4) {
        const alpha = data[index + 3] / 255
        r += data[index] * alpha
        g += data[index + 1] * alpha
        b += data[index + 2] * alpha
        a += alpha
      }
      averages.set(url, a === 0 ? null : [r / a, g / a, b / a, a / 64])
    } catch {
      averages.set(url, null)
    }
  }
  image.onerror = () => averages.set(url, null)
  image.src = url
  return undefined
}

function parseColor(value: string): Rgba | null {
  const match = /rgba?\(([^)]+)\)/.exec(value)
  if (match !== null) {
    const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number)
    return [parts[0], parts[1], parts[2], parts[3] ?? 1]
  }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)
  if (hex !== null) {
    const digits = hex[1].length === 3 ? [...hex[1]].map((digit) => digit + digit).join('') : hex[1]
    return [parseInt(digits.slice(0, 2), 16), parseInt(digits.slice(2, 4), 16), parseInt(digits.slice(4, 6), 16), 1]
  }
  return null
}

function luminance(r: number, g: number, b: number): number {
  const linear = (channel: number) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}
