import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-sensors', [
  {
    versions: '>=58 <59',
    note: "sensors read the motion panel: the phone's pose and rotation, shakes, walks, pressure, light and steps",
    files: {
      // Every sensor but the pedometer is a `DeviceSensor` over its native module: replacing the base class
      // simulates them all and keeps each sensor's own file, types and enums.
      'build/DeviceSensor.js': './DeviceSensor.ts',
      'build/ExponentPedometer.web.js': './ExponentPedometer.ts',
    },
  },
])
