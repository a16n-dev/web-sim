import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-task-manager', [
  {
    versions: '>=58 <59',
    note: 'registered tasks kept for the session, so the registration calls answer as on a device; tasks never run',
    files: { 'build/ExpoTaskManager.web.js': './ExpoTaskManager.ts' },
  },
])
