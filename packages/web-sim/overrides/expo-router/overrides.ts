import { defineOverrides } from '../../src/node/overrides/define.ts'

const SHARED = {
  'build/native-tabs/NativeTabsView.web.js': './NativeTabsView.tsx',
  'build/SafeAreaProvider.js': './SafeAreaProvider.ts',
}

/**
 * expo-router takes its base URL (`EXPO_BASE_URL`) off the path before matching a route, and puts it back on the paths
 * it navigates to, but only outside development, where an exported site is served under it. web-sim serves under its
 * `base` in development, and sets `EXPO_BASE_URL` to it, so these apply it in development too.
 */
const baseUrlInDevelopment = (file: string, name: string) => ({
  file,
  replace: (source: string) =>
    source.replace(
      `function ${name}(path, baseUrl = process.env.EXPO_BASE_URL) {\n    if (process.env.NODE_ENV !== 'development') {`,
      `function ${name}(path, baseUrl = process.env.EXPO_BASE_URL) {\n    {`,
    ),
})

export default defineOverrides('expo-router', [
  {
    versions: '>=58 <59',
    note: "native tabs drawn as the platform tab bar; device safe-area insets; the native stack's autoHideHomeIndicator drives the home indicator and its statusBarStyle the status bar, and its modal and form sheet presentations are sheets; its bundled React Navigation (headers, back button, tab bar, fonts) sees the device's platform, while expo-router's own linking stays on its web path; routes under web-sim's base",
    platform: { device: ['build/react-navigation/'] },
    files: {
      ...SHARED,
      'build/react-navigation/native-stack/views/NativeStackView.js': './NativeStackView.tsx',
    },
    patch: [
      baseUrlInDevelopment('build/fork/getStateFromPath-forks.js', 'stripBaseUrl'),
      baseUrlInDevelopment('build/fork/getPathFromState-forks.js', 'appendBaseUrl'),
      baseUrlInDevelopment('build/fork/getPathFromState.js', 'appendBaseUrl'),
    ],
  },
  {
    versions: '>=55 <58',
    note: 'native tabs drawn as the platform tab bar; device safe-area insets',
    files: SHARED,
  },
])
