import { definePlugin } from '../../src/node/plugins.ts'

/**
 * The on-screen keyboard: drawn on the screen when the app focuses a text field, typed on by tapping it, and reported
 * to the app through React Native's `Keyboard` and react-native-keyboard-controller. Every app with a text field
 * needs it, so it is always active.
 */
export default definePlugin({
  name: 'keyboard',
  overrides: './overrides',
  shell: './shell.tsx',
  app: './app.ts',
})
