import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-background-task', [
  {
    versions: '>=58 <59',
    note: 'background tasks available and registered with the task manager; the worker never runs them',
    files: { 'build/ExpoBackgroundTaskModule.web.js': './ExpoBackgroundTaskModule.ts' },
  },
])
