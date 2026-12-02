import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('react-native-keyboard-controller', [
  {
    versions: '>=1.22 <1.23',
    note: 'follows the drawn keyboard: events, animated values, avoiding, sticky and aware scroll views',
    replace: './KeyboardController.tsx',
  },
])
