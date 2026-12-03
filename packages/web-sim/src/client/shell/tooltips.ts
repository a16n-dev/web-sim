/**
 * Tooltips for the shell's icon buttons (ported from ios-keyboard). Any element with `data-tooltip` shows it on hover or keyboard focus, below
 * the element, or to its right with `data-tooltip-side="right"`. The tooltip lives on the page's body, so a panel's
 * edge cannot clip it.
 */

const SHOW_DELAY_MS = 350
/** After a tooltip hides, another one shows straight away for this long, so moving along a row reads quickly. */
const WARM_MS = 600
const GAP = 8
const EDGE = 8

export function installTooltips(document: Document): () => void {
  const tip = document.createElement('div')
  tip.className = 'ws-tooltip'
  tip.setAttribute('role', 'tooltip')
  tip.hidden = true
  document.body.append(tip)

  let current: HTMLElement | null = null
  let showTimer = 0
  let warmUntil = 0

  const place = (element: HTMLElement) => {
    const view = document.defaultView!
    const rect = element.getBoundingClientRect()
    const box = tip.getBoundingClientRect()
    let left: number
    let top: number
    if (element.dataset.tooltipSide === 'right') {
      left = rect.right + GAP
      top = rect.top + rect.height / 2 - box.height / 2
    } else {
      left = rect.left + rect.width / 2 - box.width / 2
      top = rect.bottom + GAP
      if (top + box.height > view.innerHeight - EDGE) {
        top = rect.top - GAP - box.height
      }
    }
    tip.style.left = `${Math.max(EDGE, Math.min(left, view.innerWidth - box.width - EDGE))}px`
    tip.style.top = `${Math.max(EDGE, top)}px`
  }

  const show = (element: HTMLElement) => {
    tip.textContent = element.dataset.tooltip ?? ''
    // A tooltip with a line break (a log row's kind, then its summary) wraps; a button's label stays on one line.
    tip.classList.toggle('ws-tooltip-wrap', tip.textContent.includes('\n'))
    tip.hidden = false
    place(element)
  }

  const hide = () => {
    window.clearTimeout(showTimer)
    if (!tip.hidden) {
      warmUntil = performance.now() + WARM_MS
    }
    tip.hidden = true
    current = null
  }

  const enter = (target: EventTarget | null) => {
    const element = target instanceof Element ? target.closest<HTMLElement>('[data-tooltip]') : null
    if (element === current) {
      return
    }
    hide()
    if (element === null || element.dataset.tooltip === '') {
      return
    }
    current = element
    if (performance.now() < warmUntil) {
      show(element)
    } else {
      showTimer = window.setTimeout(() => show(element), SHOW_DELAY_MS)
    }
  }

  const onOver = (event: PointerEvent) => enter(event.target)
  const onFocus = (event: FocusEvent) => {
    if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) {
      enter(event.target)
    }
  }
  const onLeave = (event: PointerEvent) => {
    if (current !== null && !(event.relatedTarget instanceof Node && current.contains(event.relatedTarget))) {
      hide()
    }
  }

  document.addEventListener('pointerover', onOver)
  document.addEventListener('pointerout', onLeave)
  document.addEventListener('pointerdown', hide, true)
  document.addEventListener('focusin', onFocus)
  document.addEventListener('focusout', hide)
  window.addEventListener('scroll', hide, true)
  return () => {
    hide()
    tip.remove()
    document.removeEventListener('pointerover', onOver)
    document.removeEventListener('pointerout', onLeave)
    document.removeEventListener('pointerdown', hide, true)
    document.removeEventListener('focusin', onFocus)
    document.removeEventListener('focusout', hide)
    window.removeEventListener('scroll', hide, true)
  }
}
