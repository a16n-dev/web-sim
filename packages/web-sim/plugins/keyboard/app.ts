import { plugin } from 'web-sim/runtime'
import { deleteBackward, focusedField, insertText, pressReturn, readFieldConfig, replaceBeforeCaret, textBeforeCaret } from './fields.ts'
import { type Edit, INITIAL_KEYBOARD, type KeyboardState } from './state.ts'
import { enableKeyboardTaps } from './taps.ts'

/**
 * The keyboard's half in the app's window. It tells the shell which field has the focus and what it asks for, and
 * the text before the caret; it makes the edits the drawn keyboard's keys ask for. It keeps nothing itself: the
 * focused field is always the document's.
 */
const keyboard = plugin<KeyboardState>('keyboard', INITIAL_KEYBOARD)

const announceFocus = () => {
  const field = focusedField(document)
  if (field !== null) {
    keyboard.emit('focus', { config: readFieldConfig(field), textBefore: textBeforeCaret(field) })
  }
}

const onFocusIn = (event: FocusEvent) => {
  if (event.target === document.activeElement && focusedField(document) !== null) {
    announceFocus()
  }
}

// Focus moving from one field to the next passes through the body; only a focus that stays out hides the keyboard.
const onFocusOut = () => {
  setTimeout(() => {
    if (focusedField(document) === null) {
      keyboard.emit('blur')
    }
  }, 0)
}

const onTextChange = () => {
  const field = focusedField(document)
  if (field !== null) {
    keyboard.emit('text', { textBefore: textBeforeCaret(field) })
  }
}

// The computer's keyboard types into the field as usual; the drawn keyboard lights the key up.
const onKeyDown = (event: KeyboardEvent) => {
  if (event.isTrusted && !event.metaKey && !event.ctrlKey && focusedField(document) === event.target) {
    keyboard.emit('physical-key', { key: event.key })
  }
}

const edit = (payload: unknown) => {
  const field = focusedField(document)
  if (field === null) {
    return
  }
  const change = payload as Edit
  switch (change.type) {
    case 'insert':
      insertText(field, change.text)
      break
    case 'delete':
      deleteBackward(field)
      break
    case 'replace':
      replaceBeforeCaret(field, change.length, change.text)
      break
    case 'return':
      pressReturn(field)
      break
  }
  onTextChange()
}

const dismiss = () => focusedField(document)?.blur()

document.addEventListener('focusin', onFocusIn)
document.addEventListener('focusout', onFocusOut)
document.addEventListener('input', onTextChange)
document.addEventListener('selectionchange', onTextChange)
document.addEventListener('keydown', onKeyDown, true)
const stopTaps = enableKeyboardTaps(document)

// The shell keeps these listeners, so they go when this document does: a reload, or a device change.
const removals = [keyboard.on('edit', edit), keyboard.on('dismiss', dismiss), keyboard.on('sync', announceFocus)]
window.addEventListener('pagehide', () => {
  removals.forEach((remove) => remove())
  stopTaps()
  keyboard.emit('blur')
})

// A new app run starts with no field focused, whatever the last run left.
keyboard.emit('blur')
