import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-application', [
  {
    versions: '>=58 <59',
    note: 'the app’s ID, version and build from app.json; Android ID and install time kept per app',
    files: { 'build/ExpoApplication.web.js': './ExpoApplication.ts' },
    patch: [
      {
        // `getAndroidId` checks `Platform.OS`, which is 'web' inside dependencies: ask the module instead.
        file: 'build/Application.js',
        replace: (source) => source.replace("if (Platform.OS !== 'android') {", 'if (ExpoApplication.androidId == null) {'),
      },
    ],
  },
])
