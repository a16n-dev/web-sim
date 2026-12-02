/**
 * Focus in the app follows the app alone, as on a phone, not whether the browser window or the app's frame has the
 * system focus. Browsers tie the two together:
 *
 * - `focus()` while the window is in the background (a script or the CLI driving the tab while the person is in
 *   their terminal) moves `document.activeElement` but fires no focus events, so neither the app's `onFocus` nor the
 *   shell's keyboard sees the field focus. The events come later, when the person returns to the window.
 * - Leaving the window, or clicking the shell around the phone (its toolbar, a panel), blurs the focused field;
 *   returning focuses it again.
 *
 * So: focus events that only say the window lost or got back the system focus are stopped before the app sees them,
 * and while the window is in the background, `focus()` and `blur()` announce the change themselves.
 */

let announced: Element | null = activeIn(document)
let announcing = false
/** The element that just got focus and the first of its `focus` and `focusin`: the other belongs to the same change. */
let arriving: { target: Element; type: string } | null = null

function activeIn(doc: Document): Element | null {
  const active = doc.activeElement
  return active === null || active === doc.body || active === doc.documentElement ? null : active
}

function onFocusEvent(event: FocusEvent): void {
  if (announcing || !(event.target instanceof Element)) {
    return
  }
  const isFocus = event.type === 'focus' || event.type === 'focusin'
  if (event.target === document.activeElement) {
    if (isFocus && arriving !== null && arriving.target === event.target && arriving.type !== event.type) {
      arriving = null
      return
    }
    // The element keeps focus while its window loses it, and gets it back when its window does.
    if (!isFocus || event.target === announced) {
      event.stopImmediatePropagation()
      return
    }
  }
  if (isFocus) {
    announced = event.target
    arriving = { target: event.target, type: event.type }
  } else if (event.type === 'focusout' && announced === event.target) {
    announced = null
  }
}

function dispatchFocus(target: Element, type: string, bubbles: boolean, relatedTarget: Element | null): void {
  // A frame being torn down (the device switched) loses its globals while React still restores focus in it.
  if (typeof FocusEvent !== 'function') {
    return
  }
  target.dispatchEvent(new FocusEvent(type, { bubbles, composed: true, relatedTarget }))
}

/** Fires the focus events the browser held back for the change from `announced` to the active element. */
function announce(): void {
  if (document.hasFocus()) {
    return
  }
  const next = activeIn(document)
  const previous = announced?.isConnected ? announced : null
  if (next === previous) {
    return
  }
  announced = next
  announcing = true
  try {
    if (previous !== null) {
      dispatchFocus(previous, 'blur', false, next)
      dispatchFocus(previous, 'focusout', true, next)
    }
    if (next !== null) {
      dispatchFocus(next, 'focus', false, previous)
      dispatchFocus(next, 'focusin', true, previous)
    }
  } finally {
    announcing = false
  }
}

for (const type of ['focus', 'blur', 'focusin', 'focusout']) {
  window.addEventListener(type, onFocusEvent as EventListener, true)
}

for (const prototype of [HTMLElement.prototype, SVGElement.prototype]) {
  const { focus, blur } = prototype
  prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    focus.call(this, options)
    announce()
  }
  prototype.blur = function (this: HTMLElement) {
    blur.call(this)
    announce()
  }
}
