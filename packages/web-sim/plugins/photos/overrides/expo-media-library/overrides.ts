import { defineOverrides } from '../../../../src/node/overrides/define.ts'
import { simulatedPlatform } from '../../../../src/node/overrides/platformPatch.ts'

export default defineOverrides('expo-media-library', [
  {
    versions: '>=58 <59',
    note: "the photos panel's library and albums, the same the photo picker shows; what the app saves shows in the panel",
    files: {
      'build/next/native/NativeMediaLibraryModule.web.js': './NativeMediaLibraryModule.ts',
      'build/legacy/ExpoMediaLibrary.web.js': './ExpoMediaLibrary.ts',
    },
    patch: [
      simulatedPlatform('build/next/js/AssetAlbum.js'),
      simulatedPlatform('build/next/js/Permissions.js'),
      simulatedPlatform('build/next/js/Query.js'),
      simulatedPlatform('build/legacy/MediaLibrary.js'),
    ],
  },
])
