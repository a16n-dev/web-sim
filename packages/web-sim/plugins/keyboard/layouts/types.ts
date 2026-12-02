import type { Insets, Orientation, Platform } from 'web-sim/shell'
import type { KeyboardType, Layer } from '../state.ts'

export type KeyAction =
  | { kind: 'letter'; char: string }
  | { kind: 'char'; char: string }
  | { kind: 'space' }
  | { kind: 'delete' }
  | { kind: 'return' }
  | { kind: 'shift' }
  | { kind: 'layer'; layer: Layer }
  | { kind: 'emoji' }
  | { kind: 'dictation' }

/** How a key is painted: a character key, a modifier, the accented return key, or a bare icon on the panel. */
export type KeyTone = 'character' | 'function' | 'accent' | 'bare'

/** One key, in points from the keyboard's top-left corner. */
export type KeySpec = {
  id: string
  action: KeyAction
  x: number
  y: number
  width: number
  height: number
  radius: number
  tone: KeyTone
  /** Shows the pressed character above the key. */
  popup: boolean
  label?: string
  /** The letters under a number pad's digit. */
  subLabel?: string
  /** Gboard's small digit in a top-row key's corner. */
  hint?: string
}

/** The strip over the keys: suggestions, or on Android the toolbar when there are none. */
export type StripSpec = { y: number; height: number; x: number; width: number }

export type KeyboardLayout = {
  platform: Platform
  width: number
  height: number
  keys: KeySpec[]
  strip: StripSpec | null
  numberPad: boolean
  /** Font sizes scale with the keys in landscape. */
  scale: number
}

/** What a layout is built from: the screen, the field, and the keyboard's settings. */
export type LayoutInput = {
  platform: Platform
  width: number
  orientation: Orientation
  insets: Insets
  /** A device with a home button has no room under the keys. */
  homeButton: boolean
  /** Android's navigation bar height under the keys. */
  navigationHeight: number
  keyboardType: KeyboardType
  layer: Layer
  suggestions: boolean
  numberRow: boolean
}

export function isNumberPad(type: KeyboardType): boolean {
  return type === 'decimal' || type === 'number' || type === 'phone'
}

export const NUMBER_PAD_SUB_LABELS: Record<string, string> = {
  '2': 'ABC',
  '3': 'DEF',
  '4': 'GHI',
  '5': 'JKL',
  '6': 'MNO',
  '7': 'PQRS',
  '8': 'TUV',
  '9': 'WXYZ',
}
