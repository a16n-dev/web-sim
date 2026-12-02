import { defineOverrides } from '../../src/node/overrides/define.ts'
import { simulatedPlatform } from '../../src/node/overrides/platformPatch.ts'

export default defineOverrides('expo-media-library', [
  {
    versions: '>=58 <59',
    note: 'the photo library permission, and the same drawn sample photos and albums as the photo picker',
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
