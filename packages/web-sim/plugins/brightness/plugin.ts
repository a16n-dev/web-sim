import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'brightness',
  packages: ['expo-brightness'],
  overrides: './overrides',
  shell: './shell.tsx',
  app: './app.ts',
})
