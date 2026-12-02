import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-navigation-bar', [
  {
    versions: '>=58 <59',
    note: "Android's JS layer on Android, driving the drawn navigation bar's style and visibility; nothing on iOS",
    files: {
      'build/NavigationBar.js': './NavigationBar.ts',
      'build/ExpoNavigationBar.js': './ExpoNavigationBar.ts',
    },
  },
])
