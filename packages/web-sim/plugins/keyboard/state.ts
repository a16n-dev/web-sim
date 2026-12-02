/**
 * The on-screen keyboard's state, shared by the shell module, the app module and the overrides.
 */

export type KeyboardType = 'default' | 'email' | 'url' | 'decimal' | 'number' | 'phone'
export type ReturnKeyType = 'default' | 'search' | 'go' | 'send' | 'done' | 'next'
export type AutoCapitalize = 'none' | 'sentences' | 'words' | 'characters'
export type Layer = 'letters' | 'numbers' | 'symbols'
export type Shift = 'off' | 'on' | 'locked'

/** What the focused field asks of the keyboard, read from its element's attributes. */
export type FieldConfig = {
  keyboardType: KeyboardType
  returnKeyType: ReturnKeyType
  autoCapitalize: AutoCapitalize
  /** Whether the field takes autocorrect suggestions: not a password, not `autoCorrect={false}`. */
  suggestions: boolean
  multiline: boolean
}

/** Where the keyboard is on the screen, as React Native's `KeyboardMetrics` gives it. */
export type KeyboardFrame = { screenX: number; screenY: number; width: number; height: number }

export type KeyboardState = {
  /** Drawn on the screen, or sliding in. */
  shown: boolean
  /** The drawn keyboard's height, in points, up from the screen's bottom. */
  height: number
  /** The keyboard's frame once it has finished showing, null once it has finished hiding: `Keyboard.metrics()`. */
  frame: KeyboardFrame | null
  /** The focused text field, or null. A field can be focused with the keyboard hidden. */
  field: FieldConfig | null
  layer: Layer
  shift: Shift
  /** Show the keyboard when a field focuses. Off is a hardware keyboard connected. */
  showOnFocus: boolean
  /** The suggestion strip over the keys. */
  suggestions: boolean
  /** Android: Gboard's row of digits over the letters. */
  numberRow: boolean
  /** How fast `type` types. */
  wordsPerMinute: number
}

export const INITIAL_KEYBOARD: KeyboardState = {
  shown: false,
  height: 0,
  frame: null,
  field: null,
  layer: 'letters',
  shift: 'off',
  showOnFocus: true,
  suggestions: true,
  numberRow: false,
  wordsPerMinute: 60,
}

/** The fields of the state that describe what is on screen now, reset when the shell or the app starts. */
export const TRANSIENT: Pick<KeyboardState, 'shown' | 'height' | 'frame' | 'field' | 'layer' | 'shift'> = {
  shown: false,
  height: 0,
  frame: null,
  field: null,
  layer: 'letters',
  shift: 'off',
}

/**
 * What the keyboard's slide looks like on each platform. iOS reports 250ms to the app, as the device does, though
 * its spring visibly settles later; Android reports no duration.
 */
export const TIMING = {
  ios: { drawnMs: 420, reportedMs: 250, curve: 'cubic-bezier(0.32, 0.72, 0, 1)', bezier: [0.32, 0.72, 0, 1] },
  android: { drawnMs: 300, reportedMs: 0, curve: 'cubic-bezier(0.2, 0, 0, 1)', bezier: [0.2, 0, 0, 1] },
} as const

/**
 * The events between the two halves. The app sends `focus`, `blur`, `text` and `physical-key`; the shell sends
 * `edit` and `dismiss`, and React Native's own keyboard events (`keyboardWillShow` and the rest) with their payload.
 */
export type AppToShell =
  | { event: 'focus'; config: FieldConfig; textBefore: string }
  | { event: 'blur' }
  | { event: 'text'; textBefore: string }
  | { event: 'physical-key'; key: string }

export type Edit =
  | { type: 'insert'; text: string }
  | { type: 'delete' }
  | { type: 'return' }
  /** Replaces the `length` characters before the caret: a suggestion taking the place of the word being typed. */
  | { type: 'replace'; length: number; text: string }

export const KEYBOARD_EVENTS = ['keyboardWillShow', 'keyboardDidShow', 'keyboardWillHide', 'keyboardDidHide'] as const
