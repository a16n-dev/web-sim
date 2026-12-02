import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'keep-awake',
  packages: ['expo-keep-awake'],
  overrides: './overrides',
  shell: './shell.tsx',
  app: './app.ts',
})
