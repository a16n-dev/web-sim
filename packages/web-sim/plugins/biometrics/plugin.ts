import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'biometrics',
  packages: ['expo-local-authentication'],
  overrides: './overrides',
  shell: './shell.tsx',
})
