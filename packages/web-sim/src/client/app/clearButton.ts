import { getState, subscribe } from '../../runtime/index.ts'

/**
 * iOS's clear button: the grey ⓧ a `TextInput` with `clearButtonMode` draws at its right end while it has text
 * (`while-editing`: while focused; `unless-editing`: while not; `always`). Tapping it empties the field, as
 * `UITextField` does, so the app's `onChangeText` gets `''`. Android has none, and React Native ignores the prop on a
 * multiline input.
 *
 * react-native-web drops the prop; the react-native-web override puts it on the element as
 * `data-clear-button-mode`. The buttons are drawn here, in a layer of their own over the app, not inside the app's
 * React tree, and follow their fields each frame while any such field is on the screen. While its button shows, a
 * field's text stops short of it, as `UITextField`'s text rect does.
 */

const SELECTOR = 'input[data-clear-button-mode]'
const SIZE = 19
/** From the button's right edge to the field's, as `UITextField` lays out its clear button. */
const INSET = 7
const SHOWN = 'data-web-sim-clear-shown'

let layer: HTMLDivElement | null = null
const buttons = new Map<HTMLInputElement, HTMLButtonElement>()
let frame = 0

function ensureLayer(): HTMLDivElement {
  if (layer === null) {
    layer = document.createElement('div')
    layer.id = 'web-sim-clear-buttons'
    layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483646'
    document.body.appendChild(layer)
    const style = document.createElement('style')
    style.textContent = `input[${SHOWN}] { padding-right: calc(var(--web-sim-clear-padding, 0px) + ${SIZE + INSET + 4}px) !important; }`
    document.head.appendChild(style)
  }
  return layer
}

function shouldShow(field: HTMLInputElement): boolean {
  if (getState().device.platform !== 'ios' || field.value === '' || field.readOnly || field.disabled) {
    return false
  }
  const mode = field.dataset.clearButtonMode
  const editing = document.activeElement === field
  return mode === 'always' || (mode === 'while-editing' && editing) || (mode === 'unless-editing' && !editing)
}

/** Whether the field's right end is on the screen and not under anything else (a sheet, a list's clipping). */
function reachable(field: HTMLInputElement, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) {
    return false
  }
  for (const element of document.elementsFromPoint(x, y)) {
    if (element === field) {
      return true
    }
    if (!(layer?.contains(element) ?? false)) {
      return false
    }
  }
  return false
}

function makeButton(field: HTMLInputElement): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.setAttribute('aria-label', 'Clear text')
  button.tabIndex = -1
  button.style.cssText = `position:fixed;width:${SIZE}px;height:${SIZE}px;padding:0;border:0;border-radius:50%;pointer-events:auto;display:flex;align-items:center;justify-content:center;cursor:default`
  button.innerHTML = `<svg width="7" height="7" viewBox="0 0 7 7" aria-hidden="true"><path d="M1 1l5 5M6 1L1 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`
  // Keeps the field's focus, so the keyboard stays up, as the clear button does.
  button.addEventListener('pointerdown', (event) => event.preventDefault())
  button.addEventListener('mousedown', (event) => event.preventDefault())
  button.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    clear(field)
  })
  return button
}

/** Empties the field so React sees it: the native setter, which React's value tracking doesn't see, then `input`. */
function clear(field: HTMLInputElement): void {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field) as object, 'value')?.set
  if (setter !== undefined) {
    setter.call(field, '')
  } else {
    field.value = ''
  }
  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward', data: null }))
}

function hide(field: HTMLInputElement): void {
  buttons.get(field)?.remove()
  buttons.delete(field)
  if (field.hasAttribute(SHOWN)) {
    field.removeAttribute(SHOWN)
    field.style.removeProperty('--web-sim-clear-padding')
  }
}

function update(): void {
  frame = 0
  const fields = Array.from(document.querySelectorAll<HTMLInputElement>(SELECTOR))
  for (const field of buttons.keys()) {
    if (!field.isConnected || !fields.includes(field)) {
      hide(field)
    }
  }
  const dark = getState().appAppearance === 'dark'
  for (const field of fields) {
    const rect = field.getBoundingClientRect()
    const right = rect.right - INSET
    const middle = rect.top + rect.height / 2
    if (!shouldShow(field) || rect.width < SIZE * 3 || !reachable(field, right - SIZE / 2, middle)) {
      hide(field)
      continue
    }
    let button = buttons.get(field)
    if (button === undefined) {
      if (!field.hasAttribute(SHOWN)) {
        field.style.setProperty('--web-sim-clear-padding', getComputedStyle(field).paddingRight)
        field.setAttribute(SHOWN, '')
      }
      button = makeButton(field)
      buttons.set(field, button)
      ensureLayer().appendChild(button)
    }
    button.style.left = `${right - SIZE}px`
    button.style.top = `${middle - SIZE / 2}px`
    // UIColor.tertiaryLabel behind a white or black cross.
    button.style.background = dark ? 'rgba(235,235,245,0.3)' : 'rgba(60,60,67,0.3)'
    button.style.color = dark ? '#1c1c1e' : '#fff'
  }
  if (fields.length > 0) {
    schedule()
  }
}

function schedule(): void {
  if (frame === 0) {
    frame = requestAnimationFrame(update)
  }
}

/** Starts following fields once one with a clear button mode appears, and stops when the last one goes. */
export function enableClearButtons(): void {
  new MutationObserver(() => {
    if (frame === 0 && (buttons.size > 0 || document.querySelector(SELECTOR) !== null)) {
      schedule()
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-clear-button-mode'] })
  document.addEventListener('focusin', schedule, true)
  document.addEventListener('focusout', schedule, true)
  document.addEventListener('input', schedule, true)
  subscribe(schedule)
  schedule()
}
