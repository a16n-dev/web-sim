import { type KeyboardController, sleep } from './controller.ts'
import { buildLayout, isNumberPad } from './layouts/index.ts'
import type { Layer } from './state.ts'

/**
 * Types a string through the keyboard at a person's speed: each character's key is pressed and held, with a shift or
 * a change of layer first when it needs one, pauses after spaces and punctuation, and some jitter. A character no
 * key makes is typed as is. With the keyboard hidden (a hardware keyboard), the characters go in at the same pace.
 */

export type TypingOptions = {
  wordsPerMinute: number
  /** Stops typing when it returns true: the field lost focus. */
  stopped: () => boolean
}

const CHARACTERS_PER_WORD = 5
const MAX_KEYS_PER_CHARACTER = 4
/** How long a key is held at natural speeds. Faster typing holds keys for less, down to one frame. */
const KEY_HOLD_MS = 85
const MIN_KEY_HOLD_MS = 16
/** The gap between keys at which the hold and the pauses after spaces and punctuation are full length. */
const NATURAL_KEY_INTERVAL_MS = 200

export async function typeText(keyboard: KeyboardController, text: string, options: TypingOptions): Promise<void> {
  const keyInterval = 60000 / (options.wordsPerMinute * CHARACTERS_PER_WORD)
  const pace = Math.min(1, keyInterval / NATURAL_KEY_INTERVAL_MS)
  const hold = Math.max(MIN_KEY_HOLD_MS, KEY_HOLD_MS * pace)
  for (const char of text) {
    for (let attempt = 0; attempt < MAX_KEYS_PER_CHARACTER; attempt++) {
      if (options.stopped()) {
        return
      }
      const step = keyboard.state().shown ? nextKeyFor(keyboard, char) : ({ kind: 'raw' } as const)
      if (step.kind === 'raw') {
        keyboard.insertRaw(char)
        await sleep(jitter(keyInterval))
        break
      }
      // The hold is part of the key's time, so the typing keeps to `wordsPerMinute`.
      const held = jitter(hold, 0.25)
      await keyboard.tap(step.id, held)
      await sleep(Math.max(0, jitter(keyInterval) - held) + pauseAfter(char, step.done) * pace)
      if (step.done) {
        break
      }
    }
  }
}

type Step = { kind: 'key'; id: string; done: boolean } | { kind: 'raw' }

function nextKeyFor(keyboard: KeyboardController, char: string): Step {
  const { layer, shift } = keyboard.state()
  const config = keyboard.fieldConfig()
  if (char === ' ' && keyboard.findKey('space') !== undefined) {
    return { kind: 'key', id: 'space', done: true }
  }
  if (char === '\n') {
    return { kind: 'key', id: 'return', done: true }
  }
  if (isNumberPad(config.keyboardType)) {
    return keyboard.findKey(`char:${char}`) === undefined ? { kind: 'raw' } : { kind: 'key', id: `char:${char}`, done: true }
  }
  const lower = char.toLowerCase()
  if (/^[a-z]$/.test(lower)) {
    if (layer !== 'letters') {
      return { kind: 'key', id: 'layer:letters', done: false }
    }
    const wantUpper = char !== lower
    if (wantUpper !== (shift !== 'off')) {
      return { kind: 'key', id: 'shift', done: false }
    }
    return { kind: 'key', id: `letter:${lower}`, done: true }
  }
  if (keyboard.findKey(`char:${char}`) !== undefined) {
    return { kind: 'key', id: `char:${char}`, done: true }
  }
  const target = layerContaining(keyboard, char)
  if (target === null) {
    return { kind: 'raw' }
  }
  if (layer === 'letters' || target === 'numbers') {
    return { kind: 'key', id: 'layer:numbers', done: false }
  }
  return { kind: 'key', id: 'layer:symbols', done: false }
}

function layerContaining(keyboard: KeyboardController, char: string): Layer | null {
  const current = keyboard.layout()
  for (const layer of ['numbers', 'symbols'] as const) {
    const input = { ...keyboard.layoutInput(), layer }
    if (buildLayout(input).keys.some((key) => key.id === `char:${char}`)) {
      return layer
    }
  }
  return current.keys.some((key) => key.id === `char:${char}`) ? keyboard.state().layer : null
}

function jitter(ms: number, spread = 0.4): number {
  return ms * (1 - spread + Math.random() * spread * 2)
}

function pauseAfter(char: string, typedCharacter: boolean): number {
  if (!typedCharacter) {
    return 0
  }
  if (/[.!?,]/.test(char)) {
    return 180
  }
  return char === ' ' ? 40 : 0
}
