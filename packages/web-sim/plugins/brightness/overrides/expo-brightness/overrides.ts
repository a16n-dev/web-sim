import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-brightness', [
  {
    versions: '>=58 <59',
    note: "reports and sets the brightness panel's levels, which dim the screen; Android's window and system levels",
    // The JS layer picks the Android or iOS behaviour from `Platform.OS`, which is 'web' inside dependencies.
    files: { 'build/Brightness.js': './Brightness.ts' },
  },
])
