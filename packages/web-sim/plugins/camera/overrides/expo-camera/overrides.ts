import { defineOverrides } from '../../../../src/node/overrides/define.ts'

export default defineOverrides('expo-camera', [
  {
    versions: '>=58 <59',
    note: "the camera panel's feeds instead of getUserMedia; its barcodes reach the scanner; torch and flash show in the panel",
    files: {
      'build/ExpoCamera.web.js': './ExpoCamera.tsx',
      'build/ExpoCameraManager.web.js': './ExpoCameraManager.ts',
    },
  },
])
