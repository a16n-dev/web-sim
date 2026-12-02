import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-file-system', [
  {
    versions: '>=58 <59',
    note: 'a working file system in memory and IndexedDB, for the File/Directory API and the legacy API, browsed in the storage panel',
    files: {
      // The web build has neither API: every call warns and returns nothing.
      'build/ExpoFileSystem.web.js': './ExpoFileSystem.ts',
      'build/legacy/ExponentFileSystem.web.js': './ExponentFileSystem.ts',
    },
  },
])
