import { definePlugin } from '../../src/node/plugins.ts'

// Without `packages`: the time zone and the language reach every app's dates and Intl, with expo-localization or not.
export default definePlugin({
  name: 'locale',
  overrides: './overrides',
  shell: './shell.tsx',
  app: './app.ts',
})
