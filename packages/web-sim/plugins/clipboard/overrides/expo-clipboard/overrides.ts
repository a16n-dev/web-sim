import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-clipboard', [
  {
    versions: '>=58 <59',
    note: "the phone's own pasteboard in the clipboard panel, with the change listener (which throws on the web build), iOS's URL methods and its paste prompt",
    files: { 'build/ExpoClipboard.web.js': './ExpoClipboard.ts' },
  },
])
