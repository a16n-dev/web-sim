import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-mail-composer', [
  {
    versions: '>=58 <59',
    note: 'a prefilled mail compose sheet in the platform style, instead of opening a mailto: link',
    files: { 'build/ExpoMailComposer.web.js': './ExpoMailComposer.ts' },
  },
])
