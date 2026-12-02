import { definePlugin } from '../../src/node/plugins.ts'

export default definePlugin({
  name: 'permissions',
  shell: './shell.tsx',
})
