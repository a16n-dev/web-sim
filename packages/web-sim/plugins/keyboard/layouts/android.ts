import type { Layer } from '../state.ts'
import { isNumberPad, type KeyAction, type KeyboardLayout, type KeySpec, type KeyTone, type LayoutInput, NUMBER_PAD_SUB_LABELS } from './types.ts'

/**
 * Gboard with Material 3 keys, as on a Pixel: a strip for suggestions and the toolbar over four rows of rounded keys,
 * an optional number row, and the navigation bar's height under them.
 */

const DIGITS = '1234567890'
const NUMBERS_ROW_2 = '@#$_&-+()/'
const NUMBERS_ROW_3 = '*"\':;!?'
const SYMBOLS_ROW_1 = '~`|•√π÷×¶∆'
const SYMBOLS_ROW_2 = '£¢€¥^°={}\\'
const SYMBOLS_ROW_3 = '%©®™✓[]'

type Rows = { keyHeight: number; pitch: number; numberRowHeight: number; numberRowPitch: number; strip: number; top: number; bottom: number; side: number; gap: number; radius: number }

function rows(input: LayoutInput): Rows {
  const landscape = input.orientation === 'landscape'
  const bottom = input.navigationHeight + (landscape ? 4 : 8)
  return landscape
    ? { keyHeight: 34, pitch: 40, numberRowHeight: 30, numberRowPitch: 34, strip: 38, top: 2, bottom, side: Math.max(input.insets.left, input.insets.right) + 6, gap: 6, radius: 8 }
    : { keyHeight: 46, pitch: 56, numberRowHeight: 38, numberRowPitch: 46, strip: 46, top: 4, bottom, side: 4, gap: 6, radius: 10 }
}

export function androidLayout(input: LayoutInput): KeyboardLayout {
  if (isNumberPad(input.keyboardType)) {
    return numberPad(input)
  }
  const base = rows(input)
  const area = input.width - 2 * base.side
  const pitch = (area + base.gap) / 10
  const keyWidth = pitch - base.gap
  const numberRow = input.numberRow && input.layer === 'letters'
  const rowsHeight = (input.numberRow ? base.numberRowPitch : 0) + 3 * base.pitch + base.keyHeight
  const height = base.strip + base.top + rowsHeight + base.bottom
  // With the number row on, the other layers' four rows grow to keep the keyboard's height.
  const grow = input.numberRow && !numberRow ? rowsHeight / (3 * base.pitch + base.keyHeight) : 1
  const r = { ...base, keyHeight: base.keyHeight * grow, pitch: base.pitch * grow }
  const rowY = (row: number) => height - r.bottom - r.keyHeight - (3 - row) * r.pitch
  const x0 = r.side
  const key = (id: string, action: KeyAction, x: number, row: number, width: number, tone: KeyTone, label?: string): KeySpec => ({
    id,
    action,
    x,
    y: rowY(row),
    width,
    height: r.keyHeight,
    radius: r.radius,
    tone,
    popup: action.kind === 'letter' || (action.kind === 'char' && tone === 'character'),
    label,
  })
  const row = (chars: string, row: number, startX: number, letters: boolean, hints?: string) =>
    [...chars].map((char, index) => ({
      ...key(letters ? `letter:${char}` : `char:${char}`, letters ? { kind: 'letter', char } : { kind: 'char', char }, startX + index * pitch, row, keyWidth, 'character', letters ? undefined : char),
      hint: hints?.[index],
    }))
  const wide = 1.5 * pitch - r.gap
  const thirdRow = (chars: string, left: KeySpec, letters: boolean): KeySpec[] => {
    const span = area - 2 * (wide + r.gap)
    const width = (span - (chars.length - 1) * r.gap) / chars.length
    return [
      left,
      ...[...chars].map((char, index) =>
        key(letters ? `letter:${char}` : `char:${char}`, letters ? { kind: 'letter', char } : { kind: 'char', char }, x0 + wide + r.gap + index * (width + r.gap), 2, width, 'character', letters ? undefined : char),
      ),
      key('delete', { kind: 'delete' }, x0 + area - wide, 2, wide, 'function'),
    ]
  }
  const bottomRow = (layer: Layer, layerLabel: string): KeySpec[] => {
    const second: [string, KeyAction, string] =
      input.keyboardType === 'email' && input.layer === 'letters'
        ? ['char:@', { kind: 'char', char: '@' }, '@']
        : input.keyboardType === 'url' && input.layer === 'letters'
          ? ['char:/', { kind: 'char', char: '/' }, '/']
          : ['char:,', { kind: 'char', char: ',' }, ',']
    let x = x0
    const keys: KeySpec[] = []
    const add = (id: string, action: KeyAction, width: number, tone: KeyTone, label?: string) => {
      keys.push({ ...key(id, action, x, 3, width, tone, label), popup: false })
      x += width + r.gap
    }
    add(`layer:${layer}`, { kind: 'layer', layer }, wide, 'function', layerLabel)
    add(second[0], second[1], keyWidth, 'function', second[2])
    add('emoji', { kind: 'emoji' }, keyWidth, 'function')
    add('space', { kind: 'space' }, 4 * pitch - r.gap, 'character')
    add('char:.', { kind: 'char', char: '.' }, keyWidth, 'function', '.')
    add('return', { kind: 'return' }, wide, 'accent')
    return keys
  }

  let keys: KeySpec[]
  switch (input.layer) {
    case 'letters':
      keys = [
        ...row('qwertyuiop', 0, x0, true, input.numberRow ? undefined : DIGITS),
        ...row('asdfghjkl', 1, x0 + pitch / 2, true),
        ...thirdRow('zxcvbnm', key('shift', { kind: 'shift' }, x0, 2, wide, 'function'), true),
        ...bottomRow('numbers', '?123'),
      ]
      if (numberRow) {
        const y = r.strip + r.top
        keys.push(
          ...[...DIGITS].map((char, index) => ({
            ...key(`char:${char}`, { kind: 'char', char }, x0 + index * pitch, 0, keyWidth, 'character', char),
            y,
            height: r.numberRowHeight,
          })),
        )
      }
      break
    case 'numbers':
      keys = [
        ...row(DIGITS, 0, x0, false),
        ...row(NUMBERS_ROW_2, 1, x0, false),
        ...thirdRow(NUMBERS_ROW_3, key('layer:symbols', { kind: 'layer', layer: 'symbols' }, x0, 2, wide, 'function', '=\\<'), false),
        ...bottomRow('letters', 'ABC'),
      ]
      break
    case 'symbols':
      keys = [
        ...row(SYMBOLS_ROW_1, 0, x0, false),
        ...row(SYMBOLS_ROW_2, 1, x0, false),
        ...thirdRow(SYMBOLS_ROW_3, key('layer:numbers', { kind: 'layer', layer: 'numbers' }, x0, 2, wide, 'function', '?123'), false),
        ...bottomRow('letters', 'ABC'),
      ]
      break
  }
  return {
    platform: 'android',
    width: input.width,
    height,
    keys,
    strip: { y: 0, height: r.strip, x: r.side, width: area },
    numberPad: false,
    scale: r.keyHeight / 46,
  }
}

/** Gboard's number pad: three columns of digits and a column of space, delete and return. */
function numberPad(input: LayoutInput): KeyboardLayout {
  const r = rows(input)
  const height = r.top + 8 + 3 * r.pitch + r.keyHeight + r.bottom
  const area = input.width - 2 * r.side
  const gap = r.gap
  const functionWidth = area * 0.2
  const digitWidth = (area - functionWidth - 3 * gap) / 3
  const key = (id: string, action: KeyAction, column: number, row: number, tone: KeyTone, label?: string): KeySpec => ({
    id,
    action,
    x: r.side + column * (digitWidth + gap),
    y: height - r.bottom - r.keyHeight - (3 - row) * r.pitch,
    width: column === 3 ? functionWidth : digitWidth,
    height: r.keyHeight,
    radius: r.radius,
    tone,
    popup: false,
    label,
    subLabel: input.keyboardType === 'phone' && label !== undefined ? NUMBER_PAD_SUB_LABELS[label] : undefined,
  })
  const digits = [...'123456789'].map((digit, index) => key(`char:${digit}`, { kind: 'char', char: digit }, index % 3, Math.floor(index / 3), 'character', digit))
  const phone = input.keyboardType === 'phone'
  const keys = [
    ...digits,
    key(phone ? 'char:*' : 'char:,', { kind: 'char', char: phone ? '*' : ',' }, 0, 3, 'function', phone ? '*' : ','),
    key('char:0', { kind: 'char', char: '0' }, 1, 3, 'character', '0'),
    key(phone ? 'char:#' : 'char:.', { kind: 'char', char: phone ? '#' : '.' }, 2, 3, 'function', phone ? '#' : '.'),
    key(phone ? 'char:+' : 'char:-', { kind: 'char', char: phone ? '+' : '-' }, 3, 0, 'function', phone ? '+' : '-'),
    key('space', { kind: 'space' }, 3, 1, 'function'),
    key('delete', { kind: 'delete' }, 3, 2, 'function'),
    key('return', { kind: 'return' }, 3, 3, 'accent'),
  ]
  return { platform: 'android', width: input.width, height, keys, strip: null, numberPad: true, scale: r.keyHeight / 46 }
}
