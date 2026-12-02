import { definePlugin } from '../../src/node/plugins.ts'

// Without `packages`: every iPhone without a home button has the indicator. The app asks for it auto-hidden through
// its navigation library (expo-router's and React Navigation's native stack, `autoHideHomeIndicator`).
export default definePlugin({
  name: 'home-indicator',
  shell: './shell.tsx',
  app: './app.ts',
})
