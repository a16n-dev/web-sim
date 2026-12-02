/**
 * Stand-ins for deep imports into React Native's source, such as
 * `react-native/Libraries/Utilities/codegenNativeComponent`. See `DEEP_IMPORTS` in `src/node/platform.ts`.
 */
export { codegenNativeCommands, codegenNativeComponent, TurboModuleRegistry } from './library.ts'
export { Platform } from 'react-native-web'

export function resolveAssetSource(source: unknown) {
  if (typeof source === 'string') {
    return { uri: source }
  }
  return source
}
