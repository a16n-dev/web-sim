import type { PluginContext, SimState } from 'web-sim/shell'
import { buildLayout, type KeyboardLayout, type KeySpec, type LayoutInput } from './layouts/index.ts'
import { currentWord, type Suggestion } from './suggestions.ts'
import { type AutoCapitalize, type Edit, type FieldConfig, type KeyboardFrame, type KeyboardState, type Shift, TIMING, TRANSIENT } from './state.ts'

/** What changes with every key: kept out of the plugin's state, which is saved on every change. */
export type Live = { pressed: string | null; textBefore: string }

const DOUBLE_TAP_MS = 350
const DOUBLE_SPACE_MS = 600
const DELETE_REPEAT_DELAY_MS = 500
const DELETE_REPEAT_INTERVAL_MS = 90
const PHYSICAL_KEY_FLASH_MS = 90

const DEFAULT_CONFIG: FieldConfig = { keyboardType: 'default', returnKeyType: 'default', autoCapitalize: 'sentences', suggestions: true, multiline: false, appearance: 'default' }

/**
 * The keyboard's behaviour, in the shell: which keys show, what a key does, shift and caps lock, a double space for a
 * full stop, delete repeating while held, keys lighting up as the computer's keyboard types, and the keyboard
 * sliding in and out with React Native's events. Edits go to the app's half, which makes them in the field.
 */
export class KeyboardController {
  private readonly context: PluginContext<KeyboardState>
  private live: Live = { pressed: null, textBefore: '' }
  private listeners = new Set<() => void>()
  /** The last field's config, so the keys don't change while the keyboard slides away. */
  private config: FieldConfig = DEFAULT_CONFIG
  private lastShiftTap = 0
  private lastSpaceTap = 0
  private deleteRepeat: ReturnType<typeof setTimeout> | undefined
  private flashTimer: ReturnType<typeof setTimeout> | undefined
  private settleTimer: ReturnType<typeof setTimeout> | undefined
  private layoutCache: { key: string; layout: KeyboardLayout } | null = null
  /** When the keyboard last started sliding in. */
  shownAt = 0
  /** Typing waiting for the next field to focus, as the panel's Type button asks with no field focused. */
  private armed: ((keyboard: KeyboardController) => void) | null = null

  constructor(context: PluginContext<KeyboardState>) {
    this.context = context
  }

  /** Listens to the app's half. Returns the cleanup. */
  attach(): () => void {
    const { context } = this
    context.set(TRANSIENT)
    const removals = [
      context.on('focus', (payload) => {
        const { config, textBefore } = payload as { config: FieldConfig; textBefore: string }
        this.focus(config, textBefore)
      }),
      context.on('blur', () => this.blur()),
      context.on('text', (payload) => this.text((payload as { textBefore: string }).textBefore)),
      context.on('physical-key', (payload) => this.flash((payload as { key: string }).key)),
    ]
    // A field the app focused before the shell listened.
    context.emit('sync')
    return () => removals.forEach((remove) => remove())
  }

  getLive = (): Live => this.live

  /** Runs `start` when the next field focuses; null cancels. */
  arm(start: ((keyboard: KeyboardController) => void) | null): void {
    this.armed = start
    this.notify()
  }

  isArmed(): boolean {
    return this.armed !== null
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  platform(): 'ios' | 'android' {
    return this.context.sim().device.platform
  }

  state(): KeyboardState {
    return this.context.state()
  }

  fieldConfig(): FieldConfig {
    return this.state().field ?? this.config
  }

  /** What the layout is built from now. */
  layoutInput(sim: SimState = this.context.sim()): LayoutInput {
    const state = this.state()
    const config = this.fieldConfig()
    const { device, orientation } = sim
    const insets = device.insets[orientation]
    return {
      platform: device.platform,
      width: orientation === 'portrait' ? device.screen.width : device.screen.height,
      orientation,
      insets,
      homeButton: device.navigation === 'home-button',
      navigationHeight: device.platform === 'android' ? insets.bottom : 0,
      keyboardType: config.keyboardType,
      layer: state.layer,
      suggestions: state.suggestions && (device.platform === 'android' || config.suggestions),
      numberRow: state.numberRow,
    }
  }

  layout(sim: SimState = this.context.sim()): KeyboardLayout {
    const input = this.layoutInput(sim)
    const key = JSON.stringify(input)
    if (this.layoutCache?.key !== key) {
      this.layoutCache = { key, layout: buildLayout(input) }
    }
    return this.layoutCache.layout
  }

  findKey(id: string): KeySpec | undefined {
    return this.layout().keys.find((key) => key.id === id)
  }

  /**
   * Brings the keyboard in line with the focused field and the settings: shown when a field is focused and the
   * keyboard shows on focus, and at the height the current layout needs.
   */
  sync(): void {
    const state = this.state()
    this.slide(state.field !== null && state.showOnFocus)
  }

  dismiss(): void {
    this.context.emit('dismiss')
  }

  press(id: string): void {
    const key = this.findKey(id)
    if (key === undefined) {
      return
    }
    this.setLive({ pressed: id })
    if (key.action.kind === 'delete') {
      this.edit({ type: 'delete' })
      this.deleteRepeat = setTimeout(() => this.repeatDelete(), DELETE_REPEAT_DELAY_MS)
    }
  }

  release(id: string): void {
    clearTimeout(this.deleteRepeat)
    if (this.live.pressed !== id) {
      return
    }
    this.setLive({ pressed: null })
    const key = this.findKey(id)
    if (key !== undefined) {
      this.perform(key)
    }
  }

  cancel(): void {
    clearTimeout(this.deleteRepeat)
    this.setLive({ pressed: null })
  }

  async tap(id: string, holdMs: number): Promise<void> {
    this.press(id)
    await sleep(holdMs)
    this.release(id)
  }

  applySuggestion(suggestion: Suggestion): void {
    const word = currentWord(this.live.textBefore)
    this.edit({ type: 'replace', length: word.length, text: `${suggestion.replacement} ` })
  }

  /** Types a character no key makes, as a long press or the emoji keyboard would. */
  insertRaw(text: string): void {
    this.edit({ type: 'insert', text })
  }

  private focus(config: FieldConfig, textBefore: string): void {
    this.config = config
    this.live = { pressed: null, textBefore }
    this.context.set({ field: config, layer: 'letters', shift: autoShift(textBefore, config.autoCapitalize) ? 'on' : 'off' })
    this.notify()
    this.sync()
    const start = this.armed
    if (start !== null) {
      this.armed = null
      this.notify()
      start(this)
    }
  }

  private blur(): void {
    clearTimeout(this.deleteRepeat)
    this.context.set({ field: null })
    this.setLive({ pressed: null })
    this.sync()
  }

  private text(textBefore: string): void {
    if (textBefore === this.live.textBefore) {
      return
    }
    this.setLive({ textBefore })
    const state = this.state()
    if (state.shift !== 'locked' && state.field !== null) {
      this.context.set({ shift: autoShift(textBefore, state.field.autoCapitalize) ? 'on' : 'off' })
    }
  }

  private edit(edit: Edit): void {
    if (this.state().field !== null) {
      this.context.emit('edit', edit)
    }
  }

  private perform(key: KeySpec): void {
    const { action } = key
    const state = this.state()
    switch (action.kind) {
      case 'letter': {
        // The text that comes back sets the shift again, from the field's autocapitalisation.
        this.edit({ type: 'insert', text: state.shift !== 'off' ? action.char.toUpperCase() : action.char })
        break
      }
      case 'char':
        this.edit({ type: 'insert', text: action.char })
        if (action.char === "'" && state.layer !== 'letters') {
          this.context.set({ layer: 'letters' })
        }
        break
      case 'space':
        this.typeSpace()
        if (state.layer !== 'letters') {
          this.context.set({ layer: 'letters' })
        }
        break
      case 'return':
        this.edit({ type: 'return' })
        break
      case 'shift':
        this.tapShift()
        break
      case 'layer':
        this.context.set({ layer: action.layer })
        break
      case 'delete':
      case 'emoji':
      case 'dictation':
        break
    }
  }

  private typeSpace(): void {
    const now = performance.now()
    const doubleSpace = now - this.lastSpaceTap < DOUBLE_SPACE_MS && /[A-Za-z0-9] $/.test(this.live.textBefore)
    this.lastSpaceTap = doubleSpace ? 0 : now
    if (doubleSpace) {
      this.edit({ type: 'replace', length: 1, text: '. ' })
      return
    }
    this.edit({ type: 'insert', text: ' ' })
  }

  private tapShift(): void {
    const now = performance.now()
    const doubleTap = now - this.lastShiftTap < DOUBLE_TAP_MS
    this.lastShiftTap = now
    const next: Record<Shift, Shift> = { off: doubleTap ? 'locked' : 'on', on: doubleTap ? 'locked' : 'off', locked: 'off' }
    this.context.set({ shift: next[this.state().shift] })
  }

  private repeatDelete(): void {
    this.edit({ type: 'delete' })
    this.deleteRepeat = setTimeout(() => this.repeatDelete(), DELETE_REPEAT_INTERVAL_MS)
  }

  private flash(eventKey: string): void {
    const id = physicalKeyId(eventKey)
    if (id === null || !this.state().shown || this.findKey(id) === undefined) {
      return
    }
    clearTimeout(this.flashTimer)
    this.setLive({ pressed: id })
    this.flashTimer = setTimeout(() => {
      if (this.live.pressed === id) {
        this.setLive({ pressed: null })
      }
    }, PHYSICAL_KEY_FLASH_MS)
  }

  /**
   * Slides the keyboard in or out, or to a new height, with React Native's events: iOS sends `keyboardWillShow` as it
   * starts and `keyboardDidShow` as it settles; Android only the `Did` events.
   */
  private slide(show: boolean): void {
    const state = this.state()
    const sim = this.context.sim()
    const platform = sim.device.platform
    const timing = TIMING[platform]
    const screen = sim.orientation === 'portrait' ? sim.device.screen : { width: sim.device.screen.height, height: sim.device.screen.width }
    const height = this.layout(sim).height
    const at = (keyboardHeight: number, visible: boolean): KeyboardFrame => ({
      screenX: 0,
      screenY: visible ? screen.height - keyboardHeight : screen.height,
      width: screen.width,
      height: keyboardHeight,
    })
    if (show && state.shown && state.height === height) {
      return
    }
    if (!show && !state.shown) {
      return
    }
    clearTimeout(this.settleTimer)
    const start = state.shown ? at(state.height, true) : at(height, false)
    const end = show ? at(height, true) : platform === 'ios' ? at(state.height, false) : at(0, false)
    const payload =
      platform === 'ios'
        ? { startCoordinates: start, endCoordinates: end, duration: timing.reportedMs, easing: 'keyboard', isEventFromThisApp: true }
        : { endCoordinates: end, duration: timing.reportedMs, easing: 'keyboard' }
    if (show) {
      this.shownAt = performance.now()
      this.context.set({ shown: true, height })
    } else {
      this.context.set({ shown: false })
      this.cancel()
    }
    if (platform === 'ios') {
      this.context.emit(show ? 'keyboardWillShow' : 'keyboardWillHide', payload)
    }
    this.settleTimer = setTimeout(() => {
      this.context.set({ frame: show ? end : null })
      this.context.emit(show ? 'keyboardDidShow' : 'keyboardDidHide', payload)
    }, timing.drawnMs)
  }

  private setLive(patch: Partial<Live>): void {
    this.live = { ...this.live, ...patch }
    this.notify()
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener()
    }
  }
}

function autoShift(textBefore: string, mode: AutoCapitalize): boolean {
  switch (mode) {
    case 'none':
      return false
    case 'characters':
      return true
    case 'words':
      return textBefore === '' || /\s$/.test(textBefore)
    case 'sentences':
      return textBefore.trim() === '' || /[.!?]\s+$/.test(textBefore)
  }
}

function physicalKeyId(eventKey: string): string | null {
  switch (eventKey) {
    case ' ':
      return 'space'
    case 'Backspace':
      return 'delete'
    case 'Enter':
      return 'return'
    case 'Shift':
      return 'shift'
  }
  if (eventKey.length !== 1) {
    return null
  }
  return /[a-z]/i.test(eventKey) ? `letter:${eventKey.toLowerCase()}` : `char:${eventKey}`
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
