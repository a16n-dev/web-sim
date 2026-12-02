import { defineOverrides } from '../../src/node/overrides/define.ts'

const SHARED = {
  'build/native-tabs/NativeTabsView.web.js': './NativeTabsView.tsx',
  'build/SafeAreaProvider.js': './SafeAreaProvider.ts',
}

export default defineOverrides('expo-router', [
  {
    versions: '>=58 <59',
    note: "native tabs drawn as the platform tab bar; device safe-area insets; the native stack's autoHideHomeIndicator drives the home indicator and its statusBarStyle the status bar",
    files: {
      ...SHARED,
      'build/react-navigation/native-stack/views/NativeStackView.js': './NativeStackView.tsx',
    },
  },
  {
    versions: '>=55 <58',
    note: 'native tabs drawn as the platform tab bar; device safe-area insets',
    files: SHARED,
  },
])
