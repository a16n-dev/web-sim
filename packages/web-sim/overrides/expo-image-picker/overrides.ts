import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-image-picker', [
  {
    versions: '>=58 <59',
    note: 'the system photo picker over drawn sample photos, and the simulated camera',
    // The package's entry point is its TypeScript source; the build is there too, for deep imports.
    files: {
      'src/ExponentImagePicker.web.ts': './ExponentImagePicker.ts',
      'build/ExponentImagePicker.web.js': './ExponentImagePicker.ts',
    },
  },
])
