import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-screen-orientation', [
  {
    versions: '>=58 <59',
    note: 'locks rotate and hold the simulated device; rotating in the shell fires the change listeners',
    files: { 'build/ExpoScreenOrientation.web.js': './ExpoScreenOrientation.ts' },
    patch: [
      {
        // The JS layer picks the platform's options for `lockPlatformAsync` and its listener by `Platform.OS`, which
        // is 'web' in a dependency: it should see the simulated device's.
        file: 'build/ScreenOrientation.js',
        replace: (source) =>
          source.replace(
            "import { Platform, UnavailabilityError } from 'expo';",
            "import { UnavailabilityError } from 'expo';\nimport { platform as simPlatform } from 'web-sim/runtime';\nconst Platform = { get OS() { return simPlatform(); } };",
          ),
      },
    ],
  },
])
