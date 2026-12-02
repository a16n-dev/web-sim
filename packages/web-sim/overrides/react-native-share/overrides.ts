import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('react-native-share', [
  {
    versions: '>=12.3 <13',
    note: "the platform's share sheet for open and shareSingle; the package has no web build",
    files: {
      'lib/module/codegenSpec/NativeRNShare.js': './NativeRNShare.ts',
      'lib/module/helpers/platform.js': './platform.ts',
    },
  },
])
