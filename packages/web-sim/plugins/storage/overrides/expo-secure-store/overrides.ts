import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-secure-store', [
  {
    versions: '>=58 <59',
    note: 'a keychain in localStorage per app; items that require authentication ask for Face ID or a fingerprint',
    files: { 'build/ExpoSecureStore.web.js': './ExpoSecureStore.ts' },
  },
])
