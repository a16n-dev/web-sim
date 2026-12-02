import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-camera', [
  {
    versions: '>=58 <59',
    note: 'a drawn camera feed instead of getUserMedia; camera and microphone permissions from the simulator',
    files: {
      'build/ExpoCamera.web.js': './ExpoCamera.tsx',
      'build/ExpoCameraManager.web.js': './ExpoCameraManager.ts',
    },
  },
])
