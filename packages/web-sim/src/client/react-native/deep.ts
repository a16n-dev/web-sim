/**
 * Stand-ins for deep imports into React Native's source, such as
 * `react-native/Libraries/Utilities/codegenNativeComponent`. See `DEEP_IMPORTS` in `src/node/platform.ts`.
 */
export { codegenNativeCommands, codegenNativeComponent, resolveAssetSource, TurboModuleRegistry } from './library.ts'
export { Platform } from 'react-native-web'

/** `react-native/Libraries/vendor/emitter/EventEmitter`. */
export class EventEmitter {
  private readonly listeners = new Map<string, Set<(...args: unknown[]) => void>>()

  addListener(type: string, listener: (...args: unknown[]) => void) {
    const set = this.listeners.get(type) ?? new Set()
    this.listeners.set(type, set)
    set.add(listener)
    return { remove: () => set.delete(listener) }
  }

  emit(type: string, ...args: unknown[]) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(...args)
    }
  }

  removeAllListeners(type?: string) {
    if (type === undefined) {
      this.listeners.clear()
    } else {
      this.listeners.delete(type)
    }
  }

  listenerCount(type: string) {
    return this.listeners.get(type)?.size ?? 0
  }
}
