

/**
 * Scrolls the app's lists by dragging, as a finger does on a phone. Browsers only scroll with a wheel or trackpad,
 * so without this a drag over a list does nothing, or presses whatever it started on. It also answers the made-up
 * pointer events a script sends, so a swipe from `web-sim` scrolls too.
 *
 * Only vertical drags scroll. A horizontal drag is left to the app, for swipeable rows and pagers.
 */

/** How far a press moves before it counts as a drag, as a finger's tap tolerates. */
const DRAG_SLOP = 10
/** The finger's speed is measured over this much of the end of a drag, for the fling. */
const VELOCITY_WINDOW_MS = 100
/** Per millisecond, how much of its speed a fling keeps, which is close to iOS's normal deceleration. */
const FLING_DECAY_PER_MS = 0.998
const FLING_MIN_SPEED = 0.02

type Drag = {
  pointerId: number
  target: Element
  startX: number
  startY: number
  scroller: HTMLElement | null
  anchorY: number
  anchorTop: number
  samples: { t: number; y: number }[]
}

export function enableDragScroll(document: Document): () => void {
  const view = document.defaultView
  if (view === null) {
    return () => undefined
  }
  let drag: Drag | null = null
  let fling = 0

  const stopFling = () => {
    view.cancelAnimationFrame(fling)
    fling = 0
  }

  const onDown = (event: PointerEvent) => {
    stopFling()
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof view.Element)) {
      return
    }
    drag = {
      pointerId: event.pointerId,
      target: event.target,
      startX: event.clientX,
      startY: event.clientY,
      scroller: null,
      anchorY: 0,
      anchorTop: 0,
      samples: [],
    }
  }

  const onMove = (event: PointerEvent) => {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    if (drag.scroller === null) {
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (Math.hypot(dx, dy) < DRAG_SLOP) {
        return
      }
      const scroller = Math.abs(dy) > Math.abs(dx) ? verticalScroller(drag.target) : null
      if (scroller === null) {
        drag = null
        return
      }
      drag.scroller = scroller
      // The list follows the finger from where it crossed the slop, not from this move, which can be far past it:
      // a replayed swipe's first move is one recorded sample, often 100 pt or more from the start.
      drag.anchorY = drag.startY + Math.sign(dy) * DRAG_SLOP
      drag.anchorTop = scroller.scrollTop
      document.getSelection()?.removeAllRanges()
      document.documentElement.style.userSelect = 'none'
      // The list takes the touch from the press it started as, even at its top or bottom where it can't move (a
      // phone bounces it), so letting go back over the press doesn't press. react-native-web gives up a press
      // when a scroll view around it scrolls.
      scroller.dispatchEvent(new view.Event('scroll'))
    }
    markUserScrolling(view)
    drag.scroller.scrollTop = drag.anchorTop - (event.clientY - drag.anchorY)
    const now = event.timeStamp
    drag.samples.push({ t: now, y: event.clientY })
    while (drag.samples.length > 2 && now - drag.samples[0].t > VELOCITY_WINDOW_MS) {
      drag.samples.shift()
    }
  }

  const onUp = (event: PointerEvent) => {
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    const { scroller, samples } = drag
    drag = null
    if (scroller === null) {
      return
    }
    document.documentElement.style.userSelect = ''
    const first = samples[0]
    const last = samples.at(-1)
    if (event.type === 'pointerup' && first !== undefined && last !== undefined && last.t > first.t) {
      startFling(scroller, -(last.y - first.y) / (last.t - first.t))
    }
  }

  const startFling = (scroller: HTMLElement, startSpeed: number) => {
    let speed = startSpeed
    let previous = view.performance.now()
    // Kept apart from scrollTop, which rounds to whole pixels and would swallow a slow fling's small steps.
    let position = scroller.scrollTop
    const end = scroller.scrollHeight - scroller.clientHeight
    const step = (now: number) => {
      const elapsed = now - previous
      previous = now
      speed *= FLING_DECAY_PER_MS ** elapsed
      position = Math.max(0, Math.min(end, position + speed * elapsed))
      markUserScrolling(view)
      scroller.scrollTop = position
      const atEdge = position === 0 || position === end
      fling = Math.abs(speed) < FLING_MIN_SPEED || atEdge ? 0 : view.requestAnimationFrame(step)
    }
    fling = view.requestAnimationFrame(step)
  }

  // Dragging an image starts the browser's own drag and drop, which cancels the pointer partway through.
  const onDragStart = (event: DragEvent) => event.preventDefault()

  const onWheel = () => markUserScrolling(view)

  const options = { capture: true, passive: true }
  document.addEventListener('pointerdown', onDown, options)
  document.addEventListener('pointermove', onMove, options)
  document.addEventListener('pointerup', onUp, options)
  document.addEventListener('pointercancel', onUp, options)
  document.addEventListener('dragstart', onDragStart, { capture: true })
  document.addEventListener('wheel', onWheel, options)
  return () => {
    document.removeEventListener('wheel', onWheel, options)
    stopFling()
    document.removeEventListener('pointerdown', onDown, options)
    document.removeEventListener('pointermove', onMove, options)
    document.removeEventListener('pointerup', onUp, options)
    document.removeEventListener('pointercancel', onUp, options)
    document.removeEventListener('dragstart', onDragStart, { capture: true })
  }
}

/**
 * The list a vertical drag moves: the nearest one with more to show, or else the nearest scroll view at all, which
 * on a phone bounces under the finger even when its content fits.
 */
function verticalScroller(start: Element): HTMLElement | null {
  const view = start.ownerDocument.defaultView
  let fits: HTMLElement | null = null
  for (let element: Element | null = start; element !== null && view !== null; element = element.parentElement) {
    if (element instanceof view.HTMLElement && /(auto|scroll)/.test(view.getComputedStyle(element).overflowY)) {
      if (element.scrollHeight > element.clientHeight) {
        return element
      }
      fits ??= element
    }
  }
  return fits
}

/** How long a mark lasts, which covers the scroll events a browser sends just after the last movement. */
const MARK_MS = 250

declare global {
  interface Window {
    __webSimUserScrollingUntil?: number
  }
}

/**
 * Marks the window while the user scrolls, by dragging, flinging, or with a wheel, so code that must tell a user's
 * scroll from the app scrolling itself can.
 */
function markUserScrolling(view: Window): void {
  view.__webSimUserScrollingUntil = view.performance.now() + MARK_MS
}

/**
 * The pointer over the screen is a fingertip: a soft circle, as simulators draw a touch.
 */
export function showFingerCursor(document: Document): void {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28'><circle cx='14' cy='14' r='11' fill='rgba(128,128,128,0.35)' stroke='rgba(255,255,255,0.8)' stroke-width='1.5'/></svg>`
  const style = document.createElement('style')
  style.textContent = `html, html * { cursor: url("data:image/svg+xml,${encodeURIComponent(svg)}") 14 14, pointer !important; }`
  document.head.append(style)
}
