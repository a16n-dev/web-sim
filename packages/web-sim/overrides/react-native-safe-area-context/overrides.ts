import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('react-native-safe-area-context', [
  {
    versions: '>=4.10 <6',
    note: 'insets from the simulated device',
    files: {
      'lib/module/NativeSafeAreaProvider.web.js': './NativeSafeAreaProvider.tsx',
      'lib/commonjs/NativeSafeAreaProvider.web.js': './NativeSafeAreaProvider.tsx',
    },
  },
])
