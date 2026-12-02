import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-modules-core', [
  {
    versions: '>=1',
    note: 'type-only imports esbuild rejects',
    patch: [
      // It imports TypeScript types as values. Babel leaves them undefined; esbuild refuses to bundle them.
      { file: 'build/ts-declarations/global.js', replace: () => '' },
    ],
  },
])
