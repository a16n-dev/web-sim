import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-router', [
  {
    versions: '>=55 <59',
    note: 'native tabs drawn as the platform tab bar',
    files: {
      'build/native-tabs/NativeTabsView.web.js': './NativeTabsView.tsx',
    },
  },
])
