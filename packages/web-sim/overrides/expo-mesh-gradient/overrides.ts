import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-mesh-gradient', [
  {
    versions: '>=58 <59',
    note: 'the mesh drawn with CSS radial gradients, one per point; the package has no web build',
    files: { 'build/MeshGradientView.js': './MeshGradientView.tsx' },
  },
])
