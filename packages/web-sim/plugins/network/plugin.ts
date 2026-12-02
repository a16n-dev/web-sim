import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'network',
  overrides: './overrides',
  shell: './shell.tsx',
  app: './app.ts',
})
