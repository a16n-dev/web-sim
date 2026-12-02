import { focusedField, isEditable } from './fields.ts'

/**
 * What a tap does to the keyboard while a field is focused. A browser moves focus on every press, so any tap would
 * blur the field. On a phone the keyboard stays up unless a scroll view decides otherwise, by its
 * `keyboardShouldPersistTaps` (the react-native-web override puts it on the scroll view's element):
 *
 * - `never`, the default: a tap in the scroll view only dismisses the keyboard; what it landed on is not pressed.
 * - `handled`: a tap on something pressable presses it and keeps the keyboard; anywhere else dismisses it.
 * - `always`: the keyboard stays and the tap goes through.
 *
 * Outside any scroll view a tap on something pressable presses it and keeps the keyboard, as on the device, and a
 * tap on the background dismisses it, so there is always a way to put the keyboard away.
 *
 * react-native-web presses on `click`, so a tap is swallowed by stopping its click; its pointer events still go
 * through, so drag-scrolling sees it as usual.
 */

const SCROLL_VIEW_SELECTOR = '[data-keyboard-should-persist-taps]'
const PRESSABLE_SELECTOR = 'button, a, input, textarea, select, [role="button"], [role="link"], [role="switch"], [role="checkbox"], [role="tab"], [tabindex]'

export function enableKeyboardTaps(document: Document): () => void {
  const view = document.defaultView
  if (view === null) {
    return () => undefined
  }
  let swallowClick = false

  const onMouseDown = (event: MouseEvent) => {
    swallowClick = false
    const field = focusedField(document)
    const target = event.target as Element | null
    if (field === null || target === null || typeof target.closest !== 'function' || event.button !== 0) {
      return
    }
    if (isEditable(target)) {
      return
    }
    // Keep the focus where it is; this tap's rules decide whether the keyboard goes.
    event.preventDefault()
    const scrollView = target.closest<HTMLElement>(SCROLL_VIEW_SELECTOR)
    const pressable = target.closest(PRESSABLE_SELECTOR)
    switch (scrollView?.dataset.keyboardShouldPersistTaps) {
      case undefined:
        if (pressable === null) {
          field.blur()
        }
        return
      case 'always':
        return
      case 'handled':
        if (pressable === null || pressable === scrollView || !scrollView.contains(pressable)) {
          field.blur()
        }
        return
      default:
        field.blur()
        swallowClick = true
    }
  }

  const onClick = (event: MouseEvent) => {
    if (swallowClick) {
      swallowClick = false
      event.stopPropagation()
      event.preventDefault()
    }
  }

  // On the window, ahead of the app's own listeners on the document and its root.
  view.addEventListener('mousedown', onMouseDown, true)
  view.addEventListener('click', onClick, true)
  return () => {
    view.removeEventListener('mousedown', onMouseDown, true)
    view.removeEventListener('click', onClick, true)
  }
}
