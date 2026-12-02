import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'storage',
  // No packages: every app has localStorage, and the toolbar's reset (`reset`) is this plugin's.
  overrides: './overrides',
  shell: './shell.tsx',
})
