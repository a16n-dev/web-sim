import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('react-native-turbo-image', [
  {
    versions: '>=1.24 <1.25',
    note: 'images drawn as <img>, with fade-in, blur, monochrome and the load events; the package has no web build',
    files: { 'lib/module/TurboImage.js': './TurboImage.tsx' },
  },
])
