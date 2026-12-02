import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-contacts', [
  {
    versions: '>=58 <59',
    note: "the contacts permission, and the contacts panel's address book; the app's changes show in the panel",
    files: {
      'build/ExpoContactsNext.web.js': './ExpoContactsNext.ts',
      'build/legacy/ExpoContacts.web.js': './ExpoContacts.ts',
    },
  },
])
