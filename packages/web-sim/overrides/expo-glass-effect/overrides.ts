import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-glass-effect', [
  {
    versions: '>=58 <59',
    note: 'liquid glass drawn with backdrop blur on iOS 26; a plain view on Android, as on the device',
    files: {
      'build/GlassView.js': './GlassView.tsx',
      'build/GlassContainer.js': './GlassContainer.tsx',
      'build/isLiquidGlassAvailable.js': './availability.ts',
      'build/isGlassEffectAPIAvailable.js': './availability.ts',
    },
  },
])
