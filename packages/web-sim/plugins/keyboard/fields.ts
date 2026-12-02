import type { AutoCapitalize, FieldConfig, KeyboardAppearance, KeyboardType, ReturnKeyType } from './state.ts'

/**
 * Text fields in the app's document: which elements are fields, what keyboard they ask for, and editing them so
 * React sees the change. React Native Web renders `TextInput` as an `input` or `textarea` and turns its props into
 * attributes: `keyboardType` into `inputmode`, `returnKeyType` into `enterkeyhint`, `autoCapitalize`, `autoCorrect`,
 * `secureTextEntry` into `type="password"`. The react-native-web override adds `keyboardAppearance` as
 * `data-keyboard-appearance`.
 *
 * Elements are recognised by tag name, not `instanceof`, so this works on a document from another window.
 */

export type Editable = HTMLInputElement | HTMLTextAreaElement

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url', 'number', 'password'])

function isTextArea(element: Element): element is HTMLTextAreaElement {
  return element.tagName === 'TEXTAREA'
}

function isInput(element: Element): element is HTMLInputElement {
  return element.tagName === 'INPUT'
}

export function asEditable(element: Element | null | undefined): Editable | null {
  if (element === null || element === undefined) {
    return null
  }
  if (isTextArea(element)) {
    return element.readOnly ? null : element
  }
  if (isInput(element) && TEXT_INPUT_TYPES.has(element.type)) {
    return element.readOnly ? null : element
  }
  return null
}

/** Inside a field, or anything the user can type in. */
export function isEditable(element: Element): boolean {
  return (
    element.closest('input, textarea, [contenteditable="true"], [contenteditable=""]') !== null ||
    (element as HTMLElement).isContentEditable === true
  )
}

export function focusedField(document: Document): Editable | null {
  return asEditable(document.activeElement)
}

export function readFieldConfig(field: Editable): FieldConfig {
  const keyboardType = readKeyboardType(field)
  return {
    keyboardType,
    returnKeyType: readReturnKeyType(field),
    autoCapitalize: readAutoCapitalize(field, keyboardType),
    suggestions: keyboardType === 'default' && readAutoCorrect(field),
    multiline: isTextArea(field),
    appearance: readAppearance(field),
  }
}

function readAppearance(field: Editable): KeyboardAppearance {
  const value = field.dataset.keyboardAppearance
  return value === 'light' || value === 'dark' ? value : 'default'
}

function readKeyboardType(field: Editable): KeyboardType {
  const mode = field.getAttribute('inputmode') ?? (isInput(field) ? field.type : '')
  switch (mode) {
    case 'email':
      return 'email'
    case 'url':
      return 'url'
    case 'decimal':
      return 'decimal'
    case 'numeric':
    case 'number':
      return 'number'
    case 'tel':
      return 'phone'
    default:
      return 'default'
  }
}

function readReturnKeyType(field: Editable): ReturnKeyType {
  switch (field.getAttribute('enterkeyhint')) {
    case 'search':
      return 'search'
    case 'go':
      return 'go'
    case 'send':
      return 'send'
    case 'done':
      return 'done'
    case 'next':
      return 'next'
    default:
      return isInput(field) && field.type === 'search' ? 'search' : 'default'
  }
}

function readAutoCapitalize(field: Editable, keyboardType: KeyboardType): AutoCapitalize {
  switch (field.getAttribute('autocapitalize')) {
    case 'none':
    case 'off':
      return 'none'
    case 'words':
      return 'words'
    case 'characters':
      return 'characters'
    case 'sentences':
    case 'on':
      return 'sentences'
    default:
      return keyboardType === 'default' ? 'sentences' : 'none'
  }
}

function readAutoCorrect(field: Editable): boolean {
  if (isInput(field) && field.type === 'password') {
    return false
  }
  return field.getAttribute('autocorrect') !== 'off'
}

export function textBeforeCaret(field: Editable): string {
  // Inputs of type `email` and `number` have no selection API.
  let caret: number | null = null
  try {
    caret = field.selectionStart
  } catch {
    caret = null
  }
  return field.value.slice(0, caret ?? field.value.length)
}

/** The native `value` setter, which React's change tracking does not see, so the `input` event that follows counts. */
function setValue(field: Editable, value: string): void {
  const prototype = Object.getPrototypeOf(field) as object
  const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set
  if (setter !== undefined) {
    setter.call(field, value)
  } else {
    field.value = value
  }
}

function dispatchInput(field: Editable, inputType: string, data: string | null): void {
  const view = field.ownerDocument.defaultView
  const FieldInputEvent = view?.InputEvent ?? InputEvent
  field.dispatchEvent(new FieldInputEvent('input', { bubbles: true, inputType, data }))
}

function caretRange(field: Editable): [number, number] {
  try {
    if (field.selectionStart !== null && field.selectionEnd !== null) {
      return [field.selectionStart, field.selectionEnd]
    }
  } catch {
    // No selection API on this input type.
  }
  return [field.value.length, field.value.length]
}

/**
 * Types `text` at the caret. `execCommand` edits as typing does, with undo and an `input` event React handles; a
 * document that refuses it (its window is in the background) gets the value set and the event sent by hand.
 */
export function insertText(field: Editable, text: string): void {
  const document = field.ownerDocument
  if (document.activeElement !== field) {
    field.focus()
  }
  if (field.maxLength >= 0 && field.value.length >= field.maxLength) {
    return
  }
  if (document.execCommand('insertText', false, text)) {
    return
  }
  const [start, end] = caretRange(field)
  setValue(field, field.value.slice(0, start) + text + field.value.slice(end))
  try {
    field.setSelectionRange(start + text.length, start + text.length)
  } catch {
    // No selection API on this input type.
  }
  dispatchInput(field, 'insertText', text)
}

export function deleteBackward(field: Editable): void {
  const document = field.ownerDocument
  if (document.activeElement !== field) {
    field.focus()
  }
  if (document.execCommand('delete')) {
    return
  }
  const [start, end] = caretRange(field)
  if (start === end && start === 0) {
    return
  }
  const from = start === end ? start - 1 : start
  setValue(field, field.value.slice(0, from) + field.value.slice(end))
  try {
    field.setSelectionRange(from, from)
  } catch {
    // No selection API on this input type.
  }
  dispatchInput(field, 'deleteContentBackward', null)
}

export function replaceBeforeCaret(field: Editable, length: number, text: string): void {
  const [caret] = caretRange(field)
  try {
    field.setSelectionRange(caret - length, caret)
  } catch {
    // No selection API on this input type.
  }
  insertText(field, text)
}

/**
 * The return key: a new line in a multiline field, else Enter, which React Native Web turns into `onSubmitEditing`
 * (and a blur, unless `blurOnSubmit` / `submitBehavior` keep the focus).
 */
export function pressReturn(field: Editable): void {
  if (isTextArea(field)) {
    const init: KeyboardEventInit = { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }
    const FieldKeyboardEvent = field.ownerDocument.defaultView?.KeyboardEvent ?? KeyboardEvent
    if (field.dispatchEvent(new FieldKeyboardEvent('keydown', init))) {
      insertText(field, '\n')
    }
    field.dispatchEvent(new FieldKeyboardEvent('keyup', init))
    return
  }
  const FieldKeyboardEvent = field.ownerDocument.defaultView?.KeyboardEvent ?? KeyboardEvent
  const init: KeyboardEventInit = { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }
  const handled = !field.dispatchEvent(new FieldKeyboardEvent('keydown', init))
  field.dispatchEvent(new FieldKeyboardEvent('keyup', init))
  if (!handled && field.form !== null) {
    field.form.requestSubmit()
  }
}
