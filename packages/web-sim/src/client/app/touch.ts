/**
 * Scrolls the app's lists by dragging, as a finger does on a phone. Browsers only scroll with a wheel or trackpad,
 * so without this a drag over a list does nothing, or presses whatever it started on. It also answers the made-up
 * pointer events a script sends, so a swipe from `web-sim` scrolls too.
 *
 * A horizontal drag scrolls a horizontal list under it (a carousel, a row of chips), settling on a page when the list
 * has `pagingEnabled`. Where there is none, it is left to the app, for swipeable rows and pagers.
 *
 * On iOS a list goes past its ends as UIScrollView does: it pulls with growing resistance, a fling carries into the
 * edge and bounces, and it springs back when let go. While it is past an end, `onScroll` reports the offset iOS
 * would, below zero or past the end of the content. A RefreshControl refreshes when pulled far enough, and holds its
 * spinner open while `refreshing`. Android stops at the ends.
 *
 * The overscroll is drawn as space before or after the content (the scroll view's `::before` and `::after`), not
 * by moving the content, which would change how far the browser lets the element scroll. The refresh spinner is
 * that space's background.
 */

/** How far a press moves before it counts as a drag, as a finger's tap tolerates. */
const DRAG_SLOP = 10
/** The finger's speed is measured over this much of the end of a drag, for the fling. */
const VELOCITY_WINDOW_MS = 100
/** Per millisecond, how much of its speed a fling keeps, which is close to iOS's normal deceleration. */
const FLING_DECAY_PER_MS = 0.998
const FLING_MIN_SPEED = 0.02
/** UIScrollView's rubber band: past an end, the content moves this much of the way the finger does, less the further it goes. */
const RUBBER_BAND = 0.55
/** The spring that brings an overscrolled list back, critically damped: per millisecond, settled in about 400ms. */
const SPRING_OMEGA = 0.012
/** How far past the top a RefreshControl is pulled before it refreshes, in points the content has moved. */
const REFRESH_PULL = 90
/** The space a refreshing RefreshControl holds open above the content. */
const REFRESH_HEIGHT = 60
/** After a pull starts a refresh, how long the space stays open for the app to set `refreshing`, as React Native allows a render. */
const REFRESH_PENDING_MS = 300

type Drag = {
  pointerId: number
  target: Element
  startX: number
  startY: number
  scroller: HTMLElement | null
  anchorY: number
  /** The unbanded position the drag started from: where the list would be with no resistance. */
  anchorRaw: number
  /** The top end of the drag's rubber band, fixed for the drag so a refresh starting under the finger doesn't jump. */
  low: number
  samples: { t: number; y: number }[]
}

/** What a scroll view has beyond the browser's own scrolling: the space drawn past its ends, and its RefreshControl. */
type Scroller = {
  padTop: number
  padBottom: number
  animation: number
  /** `pulling` shows the spinner's ticks as the list is pulled, `refreshing` spins it, `ending` hides it as the space closes. */
  refresh: 'pulling' | 'refreshing' | 'ending'
  /** Until when a refresh started by a pull holds its space open without `refreshing` set. */
  pendingUntil: number
  image: string
}

declare global {
  interface HTMLElement {
    /** The space drawn before and after a scroll view's content, which its `onScroll` leaves out (overrides/react-native-web). */
    __webSimPadTop?: number
    __webSimPadBottom?: number
  }
}

export function enableDragScroll(document: Document): () => void {
  const view = document.defaultView
  if (view === null) {
    return () => undefined
  }
  const style = document.createElement('style')
  style.textContent = `
[data-web-sim-overscroll] { overflow-anchor: none; }
[data-web-sim-overscroll]::before, [data-web-sim-overscroll]::after { content: ''; display: block; flex-shrink: 0; pointer-events: none; }
[data-web-sim-overscroll]::before { height: var(--web-sim-pad-top, 0px); background: var(--web-sim-refresh-image, none) center / auto no-repeat; }
[data-web-sim-overscroll]::after { height: var(--web-sim-pad-bottom, 0px); }`
  document.head.append(style)

  const scrollers = new WeakMap<HTMLElement, Scroller>()
  const stateOf = (scroller: HTMLElement): Scroller => {
    let state = scrollers.get(scroller)
    if (state === undefined) {
      state = { padTop: 0, padBottom: 0, animation: 0, refresh: 'pulling', pendingUntil: 0, image: '' }
      scrollers.set(scroller, state)
    }
    return state
  }
  const isIos = () => document.documentElement.dataset.webSimPlatform === 'ios'
  let drag: Drag | null = null
  let sideways: SidewaysDrag | null = null
  /** Lists a finger stopped mid-animation, which carry on settling if the finger lets go without dragging them. */
  let held: HTMLElement[] = []

  /** The RefreshControl around a scroll view, which react-native-web renders as its parent. */
  const refreshControl = (scroller: HTMLElement): HTMLElement | null => {
    const parent = scroller.parentElement
    return isIos() && parent?.dataset.webSimRefresh === 'enabled' ? parent : null
  }
  const refreshHeld = (scroller: HTMLElement): boolean => {
    const control = refreshControl(scroller)
    return control !== null && (control.dataset.webSimRefreshing === 'true' || view.performance.now() < stateOf(scroller).pendingUntil)
  }

  /** How far the list goes each way at rest, as iOS's content offset: below zero while a refresh holds space above it. */
  const bounds = (scroller: HTMLElement) => {
    const state = stateOf(scroller)
    const content = scroller.scrollHeight - state.padTop - state.padBottom
    return { low: refreshHeld(scroller) ? -REFRESH_HEIGHT : 0, high: Math.max(0, content - scroller.clientHeight) }
  }
  const bounces = (scroller: HTMLElement): boolean => {
    if (!isIos()) {
      return false
    }
    const mode = scroller.dataset.webSimBounce
    return mode === 'content' ? bounds(scroller).high > 0 || refreshControl(scroller) !== null : mode !== 'none'
  }
  /** Where the list is, as iOS's content offset. */
  const positionOf = (scroller: HTMLElement) => scroller.scrollTop - stateOf(scroller).padTop

  const moveTo = (scroller: HTMLElement, y: number) => {
    const state = stateOf(scroller)
    const { high } = bounds(scroller)
    const inset = refreshHeld(scroller) ? REFRESH_HEIGHT : 0
    const padTop = Math.max(inset, -y, 0)
    const padBottom = Math.max(0, y - high)
    if (padTop !== state.padTop || padBottom !== state.padBottom) {
      state.padTop = padTop
      state.padBottom = padBottom
      scroller.__webSimPadTop = padTop
      scroller.__webSimPadBottom = padBottom
      scroller.style.setProperty('--web-sim-pad-top', `${padTop}px`)
      scroller.style.setProperty('--web-sim-pad-bottom', `${padBottom}px`)
    }
    if (padTop === 0 && state.refresh === 'ending') {
      state.refresh = 'pulling'
    }
    showSpinner(scroller, state)
    if (padTop > 0 || padBottom > 0) {
      scroller.dataset.webSimOverscroll = ''
    } else {
      delete scroller.dataset.webSimOverscroll
    }
    const before = scroller.scrollTop
    scroller.scrollTop = y + padTop
    // Moving into the space past an end leaves scrollTop alone, so the browser sends no scroll event of its own.
    if (scroller.scrollTop === before) {
      scroller.dispatchEvent(new view.Event('scroll'))
    }
  }

  const showSpinner = (scroller: HTMLElement, state: Scroller) => {
    const control = refreshControl(scroller)
    let image = ''
    if (control !== null && state.padTop > 0 && state.refresh !== 'ending') {
      const color = control.dataset.webSimRefreshTint || 'rgb(142, 142, 147)'
      const title = control.dataset.webSimRefreshTitle
      const titleColor = control.dataset.webSimRefreshTitleColor || color
      const spinning = state.refresh === 'refreshing'
      const ticks = spinning ? 8 : Math.ceil(8 * Math.min(1, state.padTop / REFRESH_PULL))
      image = ticks === 0 ? '' : spinnerImage(color, ticks, spinning, title, titleColor)
    }
    if (image !== state.image) {
      state.image = image
      if (image === '') {
        scroller.style.removeProperty('--web-sim-refresh-image')
      } else {
        scroller.style.setProperty('--web-sim-refresh-image', image)
      }
    }
  }

  const stop = (scroller: HTMLElement) => {
    const state = stateOf(scroller)
    view.cancelAnimationFrame(state.animation)
    state.animation = 0
  }

  /**
   * Moves a list on from where it is at a speed (points per millisecond): a fling that slows inside the content, and a
   * spring past an end, which a fling runs into and bounces off, and which brings a list let go past an end back.
   */
  const animate = (scroller: HTMLElement, speed: number, target?: number) => {
    stop(scroller)
    const state = stateOf(scroller)
    let y = positionOf(scroller)
    let v = speed
    let previous = view.performance.now()
    const step = (now: number) => {
      const elapsed = Math.min(now - previous, 64)
      previous = now
      const { low, high } = bounds(scroller)
      const bouncy = bounces(scroller)
      let settled = false
      for (let t = 0; t < elapsed && !settled; t += 1) {
        const dt = Math.min(1, elapsed - t)
        if (target !== undefined || y < low || y > high) {
          const edge = target ?? (y < low ? low : high)
          if (!bouncy && target === undefined) {
            y = edge
            settled = true
            break
          }
          v += (-SPRING_OMEGA * SPRING_OMEGA * (y - edge) - 2 * SPRING_OMEGA * v) * dt
          const next = y + v * dt
          // A spring that brings the list back stops at the end, not past it.
          if ((target === undefined && Math.sign(next - edge) !== Math.sign(y - edge)) || (Math.abs(next - edge) < 0.5 && Math.abs(v) < 0.02)) {
            y = edge
            settled = true
          } else {
            y = next
          }
        } else {
          v *= FLING_DECAY_PER_MS ** dt
          y += v * dt
          if (!bouncy && (y < low || y > high)) {
            y = Math.max(low, Math.min(high, y))
            settled = true
          } else if (y >= low && y <= high && Math.abs(v) < FLING_MIN_SPEED) {
            settled = true
          }
        }
      }
      markUserScrolling(view)
      moveTo(scroller, y)
      state.animation = settled ? 0 : view.requestAnimationFrame(step)
    }
    state.animation = view.requestAnimationFrame(step)
  }

  /** Lets a list that is past its ends, or holding a refresh it no longer has, settle back. */
  const settle = (scroller: HTMLElement) => {
    if (drag?.scroller === scroller || stateOf(scroller).animation !== 0) {
      return
    }
    const { low, high } = bounds(scroller)
    const y = positionOf(scroller)
    if (y < low || y > high || stateOf(scroller).padTop > Math.max(0, -y)) {
      animate(scroller, 0)
    }
  }

  const onDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || !(event.target instanceof view.Element)) {
      return
    }
    // A WebView scrolls its own page, as its native scroll view takes the finger before any list around it.
    if (event.target.closest('[data-web-sim-webview]') !== null) {
      return
    }
    drag = {
      pointerId: event.pointerId,
      target: event.target,
      startX: event.clientX,
      startY: event.clientY,
      scroller: null,
      anchorY: 0,
      anchorRaw: 0,
      low: 0,
      samples: [],
    }
    // A finger on a moving list stops it.
    held = []
    for (let element: Element | null = event.target; element !== null; element = element.parentElement) {
      if (element instanceof view.HTMLElement && scrollers.get(element)?.animation) {
        stop(element)
        held.push(element)
      }
    }
  }

  /** A horizontal list taking a drag: snapping is turned off while the finger moves it, and the start remembered. */
  const startSideways = (row: HTMLElement, from: Drag, dx: number, event: PointerEvent): SidewaysDrag => {
    view.cancelAnimationFrame(sidewaysAnimations.get(row) ?? 0)
    const snap = row.style.scrollSnapType
    const paging = /mandatory|proximity/.test(view.getComputedStyle(row).scrollSnapType)
    row.style.scrollSnapType = 'none'
    document.getSelection()?.removeAllRanges()
    document.documentElement.style.userSelect = 'none'
    // A press under the finger gives up once the list it is in scrolls.
    row.dispatchEvent(new view.Event('scroll'))
    const state: SidewaysDrag = {
      pointerId: from.pointerId,
      row,
      snap,
      paging,
      anchorX: from.startX + Math.sign(dx) * DRAG_SLOP,
      anchorLeft: row.scrollLeft,
      samples: [],
    }
    moveSideways(state, event)
    return state
  }

  const moveSideways = (state: SidewaysDrag, event: PointerEvent) => {
    const { row } = state
    markUserScrolling(view)
    row.scrollLeft = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, state.anchorLeft - (event.clientX - state.anchorX)))
    state.samples.push({ t: event.timeStamp, x: event.clientX })
    while (state.samples.length > 2 && event.timeStamp - state.samples[0].t > VELOCITY_WINDOW_MS) {
      state.samples.shift()
    }
  }

  /** Let go, a paging list settles on the nearest page or the next one when flung; any other list glides to a stop. */
  const endSideways = (state: SidewaysDrag, cancelled: boolean) => {
    document.documentElement.style.userSelect = ''
    const { row, samples, paging } = state
    const first = samples[0]
    const last = samples.at(-1)
    const speed = !cancelled && first !== undefined && last !== undefined && last.t > first.t ? -(last.x - first.x) / (last.t - first.t) : 0
    const max = row.scrollWidth - row.clientWidth
    const start = row.scrollLeft
    let x = start
    let v = speed
    const began = view.performance.now()
    let previous = began
    const page = row.clientWidth
    const target = paging && page > 0
      ? Math.max(0, Math.min(max, page * (Math.abs(speed) > PAGE_FLING_SPEED ? (speed > 0 ? Math.floor(start / page) + 1 : Math.ceil(start / page) - 1) : Math.round(start / page))))
      : null
    const step = (now: number) => {
      let settled: boolean
      if (target !== null) {
        const t = Math.min(1, (now - began) / PAGE_SETTLE_MS)
        x = start + (target - start) * (1 - (1 - t) ** 3)
        settled = t === 1
      } else {
        const elapsed = Math.min(now - previous, 64)
        v *= FLING_DECAY_PER_MS ** elapsed
        x = Math.max(0, Math.min(max, x + v * elapsed))
        settled = Math.abs(v) < FLING_MIN_SPEED || x === 0 || x === max
      }
      previous = now
      markUserScrolling(view)
      row.scrollLeft = x
      if (settled) {
        sidewaysAnimations.delete(row)
        row.style.scrollSnapType = state.snap
      } else {
        sidewaysAnimations.set(row, view.requestAnimationFrame(step))
      }
    }
    sidewaysAnimations.set(row, view.requestAnimationFrame(step))
  }
  const sidewaysAnimations = new WeakMap<HTMLElement, number>()

  const onMove = (event: PointerEvent) => {
    if (sideways !== null && event.pointerId === sideways.pointerId) {
      moveSideways(sideways, event)
      return
    }
    if (drag === null || event.pointerId !== drag.pointerId) {
      return
    }
    if (drag.scroller === null) {
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (Math.hypot(dx, dy) < DRAG_SLOP) {
        return
      }
      if (Math.abs(dx) >= Math.abs(dy)) {
        const row = horizontalScroller(drag.target)
        sideways = row === null ? null : startSideways(row, drag, dx, event)
        drag = null
        return
      }
      const scroller = verticalScroller(drag.target, scrollers)
      if (scroller === null) {
        drag = null
        return
      }
      stop(scroller)
      const state = stateOf(scroller)
      if (state.refresh === 'ending') {
        state.refresh = 'pulling'
      }
      drag.scroller = scroller
      // The list follows the finger from where it crossed the slop, not from this move, which can be far past it:
      // a replayed swipe's first move is one recorded sample, often 100 pt or more from the start.
      drag.anchorY = drag.startY + Math.sign(dy) * DRAG_SLOP
      const { low, high } = bounds(scroller)
      drag.low = low
      drag.anchorRaw = unband(positionOf(scroller), low, high, scroller.clientHeight)
      document.getSelection()?.removeAllRanges()
      document.documentElement.style.userSelect = 'none'
      // The list takes the touch from the press it started as, even at its top or bottom where it can't move (a
      // phone bounces it), so letting go back over the press doesn't press. react-native-web gives up a press
      // when a scroll view around it scrolls.
      scroller.dispatchEvent(new view.Event('scroll'))
    }
    const scroller = drag.scroller
    const { high } = bounds(scroller)
    const raw = drag.anchorRaw - (event.clientY - drag.anchorY)
    const y = bounces(scroller) ? band(raw, drag.low, high, scroller.clientHeight) : Math.max(drag.low, Math.min(high, raw))
    markUserScrolling(view)
    moveTo(scroller, y)
    pullToRefresh(scroller, y)
    const now = event.timeStamp
    drag.samples.push({ t: now, y: event.clientY })
    while (drag.samples.length > 2 && now - drag.samples[0].t > VELOCITY_WINDOW_MS) {
      drag.samples.shift()
    }
  }

  /** A RefreshControl pulled far enough refreshes while the finger is still down, as UIRefreshControl does. */
  const pullToRefresh = (scroller: HTMLElement, y: number) => {
    const control = refreshControl(scroller)
    const state = stateOf(scroller)
    if (control === null || state.refresh !== 'pulling' || control.dataset.webSimRefreshing === 'true' || -y < REFRESH_PULL) {
      return
    }
    state.refresh = 'refreshing'
    state.pendingUntil = view.performance.now() + REFRESH_PENDING_MS
    // If the app doesn't set `refreshing`, the space closes once the wait is over.
    view.setTimeout(() => {
      if (control.dataset.webSimRefreshing !== 'true') {
        endRefresh(scroller)
      }
    }, REFRESH_PENDING_MS + 16)
    showSpinner(scroller, state)
    control.dispatchEvent(new view.CustomEvent('websimrefresh'))
  }

  const endRefresh = (scroller: HTMLElement) => {
    const state = stateOf(scroller)
    state.pendingUntil = 0
    if (state.refresh === 'refreshing') {
      state.refresh = state.padTop > 0 ? 'ending' : 'pulling'
      showSpinner(scroller, state)
    }
    settle(scroller)
  }

  /** The RefreshControl override says when `refreshing` changes, from a pull or from the app. */
  const onRefreshing = (event: Event) => {
    const control = event.target
    const scroller = control instanceof view.HTMLElement ? control.firstElementChild : null
    if (!(scroller instanceof view.HTMLElement) || refreshControl(scroller) === null) {
      return
    }
    const state = stateOf(scroller)
    if (control instanceof view.HTMLElement && control.dataset.webSimRefreshing === 'true') {
      state.refresh = 'refreshing'
      // Set by the app rather than a pull, the spinner shows if the list is at its top.
      if (drag?.scroller !== scroller && state.animation === 0 && positionOf(scroller) <= 0) {
        animate(scroller, 0, -REFRESH_HEIGHT)
      } else {
        showSpinner(scroller, state)
      }
    } else {
      endRefresh(scroller)
    }
  }

  const onUp = (event: PointerEvent) => {
    if (sideways !== null && event.pointerId === sideways.pointerId) {
      endSideways(sideways, event.type !== 'pointerup')
      sideways = null
      return
    }
    const stopped = held
    held = []
    for (const scroller of stopped) {
      if (scroller !== drag?.scroller) {
        settle(scroller)
      }
    }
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
    const { low, high } = bounds(scroller)
    const y = positionOf(scroller)
    if (y < low || y > high) {
      // Let go past an end, the list springs back.
      animate(scroller, 0)
    } else if (event.type === 'pointerup' && first !== undefined && last !== undefined && last.t > first.t) {
      animate(scroller, -(last.y - first.y) / (last.t - first.t))
    }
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
  document.addEventListener('websimrefreshing', onRefreshing, { capture: true })
  return () => {
    document.removeEventListener('wheel', onWheel, options)
    document.removeEventListener('pointerdown', onDown, options)
    document.removeEventListener('pointermove', onMove, options)
    document.removeEventListener('pointerup', onUp, options)
    document.removeEventListener('pointercancel', onUp, options)
    document.removeEventListener('dragstart', onDragStart, { capture: true })
    document.removeEventListener('websimrefreshing', onRefreshing, { capture: true })
    style.remove()
  }
}

/** UIScrollView's resistance: `distance` past an end moves the content this far, never as far as `size`. */
function rubberBand(distance: number, size: number): number {
  return (1 - 1 / ((distance * RUBBER_BAND) / size + 1)) * size
}

function unrubberBand(moved: number, size: number): number {
  return (size / RUBBER_BAND) * (1 / (1 - Math.min(moved, size * 0.99) / size) - 1)
}

type SidewaysDrag = {
  pointerId: number
  row: HTMLElement
  /** The list's own `scroll-snap-type`, put back once it settles. */
  snap: string
  paging: boolean
  anchorX: number
  anchorLeft: number
  samples: { t: number; x: number }[]
}

/** A release this fast (points per millisecond) turns a paging list's page even short of halfway, as UIScrollView does. */
const PAGE_FLING_SPEED = 0.3
const PAGE_SETTLE_MS = 300

/** The horizontal list a sideways drag moves: the nearest one with more to show across. */
function horizontalScroller(start: Element): HTMLElement | null {
  const view = start.ownerDocument.defaultView
  for (let element: Element | null = start; element !== null && view !== null; element = element.parentElement) {
    if (element instanceof view.HTMLElement && /(auto|scroll)/.test(view.getComputedStyle(element).overflowX) && element.scrollWidth > element.clientWidth) {
      return element
    }
  }
  return null
}

/** Where a list is with the finger at `raw`, past an end by less than the finger is. */
function band(raw: number, low: number, high: number, size: number): number {
  if (raw < low) {
    return low - rubberBand(low - raw, size)
  }
  if (raw > high) {
    return high + rubberBand(raw - high, size)
  }
  return raw
}

function unband(y: number, low: number, high: number, size: number): number {
  if (y < low) {
    return low - unrubberBand(low - y, size)
  }
  if (y > high) {
    return high + unrubberBand(y - high, size)
  }
  return y
}

/**
 * The list a vertical drag moves: the nearest one with more to show, or else the nearest scroll view at all, which
 * on a phone bounces under the finger even when its content fits.
 */
function verticalScroller(start: Element, scrollers: WeakMap<HTMLElement, Scroller>): HTMLElement | null {
  const view = start.ownerDocument.defaultView
  let fits: HTMLElement | null = null
  for (let element: Element | null = start; element !== null && view !== null; element = element.parentElement) {
    if (element instanceof view.HTMLElement && /(auto|scroll)/.test(view.getComputedStyle(element).overflowY)) {
      const state = scrollers.get(element)
      const pads = state === undefined ? 0 : state.padTop + state.padBottom
      if (element.scrollHeight - pads > element.clientHeight) {
        return element
      }
      fits ??= element
    }
  }
  return fits
}

/**
 * iOS's activity indicator as an image: eight ticks round a circle, drawn one by one from the top as a list is
 * pulled, then turning.
 */
function spinnerImage(color: string, ticks: number, spinning: boolean, title: string | undefined, titleColor: string): string {
  const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  const lines = Array.from({ length: ticks }, (_, i) => {
    const opacity = spinning ? 1 - i * 0.11 : 1
    // Spinning, the brightest tick leads clockwise and the rest trail behind it.
    const angle = spinning ? -i * 45 : i * 45
    return `<line x1='14' y1='5' x2='14' y2='9.5' stroke='${escape(color)}' stroke-width='2.4' stroke-linecap='round' opacity='${opacity.toFixed(2)}' transform='rotate(${angle} 14 14)'/>`
  }).join('')
  const turn = spinning
    ? `<animateTransform attributeName='transform' type='rotate' calcMode='discrete' dur='0.8s' repeatCount='indefinite' values='${Array.from({ length: 8 }, (_, i) => `${i * 45} 14 14`).join(';')}'/>`
    : ''
  const height = title ? 50 : 28
  const width = title ? 240 : 28
  const label = title
    ? `<text x='${width / 2}' y='45' text-anchor='middle' font-family='-apple-system, system-ui, sans-serif' font-size='13' fill='${escape(titleColor)}'>${escape(title)}</text>`
    : ''
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}'><g transform='translate(${width / 2 - 14} 0)'><g>${lines}${turn}</g></g>${label}</svg>`
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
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
