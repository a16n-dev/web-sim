import { defineOverrides } from '../../../src/node/overrides/define.ts'

export default defineOverrides('@backpackapp-io/react-native-toast', [
  {
    versions: '>=0.13 <0.14',
    note: 'a type re-exported as a value, which esbuild rejects',
    patch: [
      // `ToastAnimationType` is a TypeScript type. Metro's Babel leaves it undefined; esbuild refuses to bundle it.
      {
        file: 'lib/module/index.js',
        replace: (source) => source.replace('export { ToastPosition, ToastAnimationType }', 'export { ToastPosition }'),
      },
    ],
  },
])
