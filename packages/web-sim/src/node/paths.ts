import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** The web-sim package's root. */
export const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const at = (relative: string) => path.join(PACKAGE_ROOT, relative)

export const CLIENT_ENTRY = at('src/client/entry.ts')
export const RUNTIME_ENTRY = at('src/runtime/index.ts')
export const BUILT_IN_OVERRIDES = at('overrides')
export const BUILT_IN_PLUGINS = at('plugins')
export const SHELL_API_ENTRY = at('src/plugin/index.ts')
/** What `react-native` resolves to for dependencies: react-native-web, plus what it lacks. */
export const RN_LIBRARY_SHIM = at('src/client/react-native/library.ts')
/** What `react-native` resolves to for app code: the same, reporting the simulated platform. */
export const RN_APP_SHIM = at('src/client/react-native/app.ts')
export const RN_DEEP_SHIM = at('src/client/react-native/deep.ts')
