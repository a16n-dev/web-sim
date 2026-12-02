import { defineOverrides } from '../../../../src/node/overrides/define.ts'
import { simulatedPlatform } from '../../../../src/node/overrides/platformPatch.ts'

export default defineOverrides('expo-calendar', [
  {
    versions: '>=58 <59',
    note: "calendar and reminders permissions, and the calendar panel's calendars and events; the app's changes show in the panel",
    files: {
      'build/ExpoCalendar.web.js': './ExpoCalendar.ts',
      'build/legacy/ExpoCalendar.web.js': './LegacyExpoCalendar.ts',
    },
    patch: [simulatedPlatform('build/Calendar.js'), simulatedPlatform('build/legacy/Calendar.js')],
  },
])
