import { androidLayout } from './android.ts'
import { iosLayout } from './ios.ts'
import type { KeyboardLayout, LayoutInput } from './types.ts'

export type { KeyAction, KeyboardLayout, KeySpec, LayoutInput, StripSpec } from './types.ts'
export { isNumberPad } from './types.ts'

export function buildLayout(input: LayoutInput): KeyboardLayout {
  return input.platform === 'ios' ? iosLayout(input) : androidLayout(input)
}
