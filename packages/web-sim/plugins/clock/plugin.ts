import { definePlugin } from '../../src/node/plugins.ts'

// Without `packages`: every app's `Date` reads the phone's clock.
export default definePlugin({
  name: 'clock',
  shell: './shell.tsx',
  app: './app.ts',
})
