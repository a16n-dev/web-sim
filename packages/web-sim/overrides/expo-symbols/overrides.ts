import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-symbols', [
  {
    versions: '>=58 <59',
    note: 'symbols drawn from Material Symbols, with SF Symbol names mapped to their nearest Material ones',
    files: { 'build/SymbolView.js': './SymbolView.tsx' },
  },
])
