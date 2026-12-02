import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-contacts', [
  {
    versions: '>=58 <59',
    note: 'the contacts permission, and an address book of a few made-up people',
    files: {
      'build/ExpoContactsNext.web.js': './ExpoContactsNext.ts',
      'build/legacy/ExpoContacts.web.js': './ExpoContacts.ts',
    },
  },
])
