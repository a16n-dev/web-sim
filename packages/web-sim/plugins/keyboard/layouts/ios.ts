import type { KeyboardType, Layer } from '../state.ts'
import { isNumberPad, type KeyAction, type KeyboardLayout, type KeySpec, type LayoutInput, NUMBER_PAD_SUB_LABELS } from './types.ts'

/**
 * The iOS 26 keyboard. Measured on an iPhone 17 Pro in portrait (402 points wide); other widths scale across, and
 * landscape and home-button phones have their own rows, as iOS draws them.
 */

const NUMBERS_ROW_1 = '1234567890'
const NUMBERS_ROW_2 = '-/:;()$&@"'
const SYMBOLS_ROW_1 = '[]{}#%^*+='
const SYMBOLS_ROW_2 = '_\\|~<>£€¥•'
const PUNCTUATION_ROW = ".,?!'"

/** Points from the bottom of the keyboard and from the top of the keys, per kind of phone and orientation. */
type Rows = {
  keyHeight: number
  pitch: number
  /** Under the bottom row: room for the emoji and dictation keys and the home indicator. */
  bottom: number
  /** Over the top row, when there is no suggestion strip. */
  top: number
  strip: number
  /** The keys' left edge; they span the screen less this on both sides. */
  side: number
  gap: number
  /** Where the emoji and dictation keys go: under the keys, in the side margins, or in the bottom row. */
  accessories: 'below' | 'sides' | 'row'
  radius: number
}

function rows(input: LayoutInput): Rows {
  const landscape = input.orientation === 'landscape'
  const scale = input.width / 402
  if (input.homeButton) {
    return landscape
      ? { keyHeight: 32, pitch: 39, bottom: 3, top: 9, strip: 38, side: 3, gap: 6, accessories: 'row', radius: 6 }
      : { keyHeight: 42, pitch: 54, bottom: 3, top: 9, strip: 44, side: 3, gap: 6, accessories: 'row', radius: 8.5 }
  }
  if (landscape) {
    const side = Math.max(input.insets.left, input.insets.right)
    return { keyHeight: 32, pitch: 38, bottom: input.insets.bottom + 4, top: 6, strip: 36, side, gap: 6, accessories: 'sides', radius: 7 }
  }
  return { keyHeight: 43, pitch: 54, bottom: 71, top: 25.33, strip: 27, side: 6.67 * scale, gap: 6, accessories: 'below', radius: 8.5 }
}

export function iosLayout(input: LayoutInput): KeyboardLayout {
  if (isNumberPad(input.keyboardType)) {
    return numberPad(input)
  }
  const r = rows(input)
  const area = input.width - 2 * r.side
  const keyWidth = (area - 9 * r.gap) / 10
  const pitch = keyWidth + r.gap
  const showStrip = input.suggestions
  const height = r.bottom + r.keyHeight + 3 * r.pitch + r.top + (showStrip ? r.strip : 0)
  // Rows counted from the top: 0 is the top row.
  const rowY = (row: number) => height - r.bottom - r.keyHeight - (3 - row) * r.pitch
  const key = (id: string, action: KeyAction, x: number, row: number, width: number, label?: string): KeySpec => ({
    id,
    action,
    x,
    y: rowY(row),
    width,
    height: r.keyHeight,
    radius: r.radius,
    tone: action.kind === 'letter' || action.kind === 'char' || action.kind === 'space' ? 'character' : 'function',
    popup: action.kind === 'letter' || action.kind === 'char',
    label,
  })
  const x0 = r.side
  const modifierWidth = 1.5 * pitch - 2.3 * r.gap
  const thirdRowX = x0 + 1.5 * pitch
  const deleteX = x0 + area - modifierWidth

  const letterRow = (letters: string, startX: number, row: number) =>
    [...letters].map((char, index) => key(`letter:${char}`, { kind: 'letter', char }, startX + index * pitch, row, keyWidth))
  const characterRow = (chars: string, row: number) =>
    [...chars].map((char, index) => key(`char:${char}`, { kind: 'char', char }, x0 + index * pitch, row, keyWidth, char))

  const punctuationRow = (layer: Layer, label: string): KeySpec[] => {
    const span = 7 * keyWidth + 6 * r.gap
    const count = PUNCTUATION_ROW.length
    const width = (span - (count - 1) * r.gap) / count
    return [
      key(`layer:${layer}`, { kind: 'layer', layer }, x0, 2, modifierWidth, label),
      ...[...PUNCTUATION_ROW].map((char, index) => key(`char:${char}`, { kind: 'char', char }, thirdRowX + index * (width + r.gap), 2, width, char)),
      key('delete', { kind: 'delete' }, deleteX, 2, modifierWidth),
    ]
  }

  const bottomRow = (type: KeyboardType, layer: Layer, layerLabel: string): KeySpec[] => {
    const inRow = r.accessories === 'row'
    const side = area * (inRow ? 0.238 : 0.2382)
    const small = area * 0.1125
    const symbol = area * 0.1114
    const extras: [string, KeyAction, string][] =
      type === 'email'
        ? [
            ['char:@', { kind: 'char', char: '@' }, '@'],
            ['char:.', { kind: 'char', char: '.' }, '.'],
          ]
        : type === 'url'
          ? [
              ['char:/', { kind: 'char', char: '/' }, '/'],
              ['char:.', { kind: 'char', char: '.' }, '.'],
            ]
          : []
    const layerWidth = inRow ? small : side
    const leading: KeySpec[] = [key(`layer:${layer}`, { kind: 'layer', layer }, x0, 3, layerWidth, layerLabel)]
    let x = x0 + layerWidth + r.gap
    if (inRow) {
      leading.push(key('emoji', { kind: 'emoji' }, x, 3, small))
      x += small + r.gap
    }
    const returnX = x0 + area - side
    const spaceWidth = returnX - r.gap - x - extras.length * (symbol + r.gap)
    const keys = [...leading, key('space', { kind: 'space' }, x, 3, spaceWidth)]
    x += spaceWidth + r.gap
    for (const [id, action, label] of extras) {
      keys.push({ ...key(id, action, x, 3, symbol, label), popup: false })
      x += symbol + r.gap
    }
    keys.push(key('return', { kind: 'return' }, returnX, 3, side))
    return keys
  }

  const accessories = (): KeySpec[] => {
    if (r.accessories === 'row') {
      return []
    }
    const size = 34
    const centerY = r.accessories === 'below' ? height - 40 : rowY(3) + r.keyHeight / 2
    const centers = r.accessories === 'below' ? [42.5 * (input.width / 402), input.width - 43 * (input.width / 402)] : [r.side / 2, input.width - r.side / 2]
    const accessory = (id: string, action: KeyAction, centerX: number): KeySpec => ({
      id,
      action,
      x: centerX - size / 2,
      y: centerY - size / 2,
      width: size,
      height: size,
      radius: size / 2,
      tone: 'bare',
      popup: false,
    })
    return [accessory('emoji', { kind: 'emoji' }, centers[0]), accessory('dictation', { kind: 'dictation' }, centers[1])]
  }

  let keys: KeySpec[]
  switch (input.layer) {
    case 'letters':
      keys = [
        ...letterRow('qwertyuiop', x0, 0),
        ...letterRow('asdfghjkl', x0 + pitch / 2, 1),
        key('shift', { kind: 'shift' }, x0, 2, modifierWidth),
        ...letterRow('zxcvbnm', thirdRowX, 2),
        key('delete', { kind: 'delete' }, deleteX, 2, modifierWidth),
        ...bottomRow(input.keyboardType, 'numbers', '123'),
      ]
      break
    case 'numbers':
      keys = [...characterRow(NUMBERS_ROW_1, 0), ...characterRow(NUMBERS_ROW_2, 1), ...punctuationRow('symbols', '#+='), ...bottomRow('default', 'letters', 'ABC')]
      break
    case 'symbols':
      keys = [...characterRow(SYMBOLS_ROW_1, 0), ...characterRow(SYMBOLS_ROW_2, 1), ...punctuationRow('numbers', '123'), ...bottomRow('default', 'letters', 'ABC')]
      break
  }
  keys.push(...accessories())
  for (const k of keys) {
    if (k.action.kind === 'return') {
      k.tone = 'function'
    }
  }
  return {
    platform: 'ios',
    width: input.width,
    height,
    keys,
    strip: showStrip ? { y: 0, height: r.top + r.strip, x: r.side, width: area } : null,
    numberPad: false,
    scale: r.keyHeight / 43,
  }
}

function numberPad(input: LayoutInput): KeyboardLayout {
  const landscape = input.orientation === 'landscape'
  const pad = input.homeButton
    ? landscape
      ? { keyHeight: 34, pitch: 39, bottom: 3, top: 6, side: 3, gap: 6, radius: 6 }
      : { keyHeight: 46, pitch: 52, bottom: 3, top: 11, side: 5, gap: 6.67, radius: 10 }
    : landscape
      ? { keyHeight: 34, pitch: 40, bottom: input.insets.bottom + 4, top: 6, side: Math.max(input.insets.left, input.insets.right), gap: 6.67, radius: 8 }
      : { keyHeight: 48, pitch: 54, bottom: 68, top: 24.33, side: 5 * (input.width / 402), gap: 6.67, radius: 10 }
  const height = pad.bottom + pad.keyHeight + 3 * pad.pitch + pad.top
  const width = (input.width - 2 * pad.side - 2 * pad.gap) / 3
  const key = (id: string, action: KeyAction, column: number, row: number, bare: boolean, label?: string): KeySpec => ({
    id,
    action,
    x: pad.side + column * (width + pad.gap),
    y: height - pad.bottom - pad.keyHeight - (3 - row) * pad.pitch,
    width,
    height: pad.keyHeight,
    radius: pad.radius,
    tone: bare ? 'bare' : 'character',
    popup: false,
    label,
    subLabel: label === undefined ? undefined : NUMBER_PAD_SUB_LABELS[label],
  })
  const digits = [...'123456789'].map((digit, index) => key(`char:${digit}`, { kind: 'char', char: digit }, index % 3, Math.floor(index / 3), false, digit))
  const keys = [...digits, key('char:0', { kind: 'char', char: '0' }, 1, 3, false, '0')]
  if (input.keyboardType === 'decimal') {
    keys.push(key('char:.', { kind: 'char', char: '.' }, 0, 3, true, '.'))
  }
  if (input.keyboardType === 'phone') {
    keys.push(key('char:+', { kind: 'char', char: '+' }, 0, 3, true, '+*#'))
  }
  keys.push(key('delete', { kind: 'delete' }, 2, 3, true))
  return { platform: 'ios', width: input.width, height, keys, strip: null, numberPad: true, scale: pad.keyHeight / 48 }
}
