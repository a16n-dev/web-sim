import type { SourcePatch } from './define.ts'

/**
 * A patch that makes a library file's `Platform.OS` checks see the simulated device rather than `web`. For a
 * module's JS layer whose branches decide what the native module offers (iOS-only reminders, web-only refusals),
 * when the native module under it is simulated.
 */
export function simulatedPlatform(file: string): SourcePatch {
  return {
    file,
    replace: (source) =>
      /\bPlatform\.OS\b/.test(source)
        ? `import { platform as __webSimPlatform } from 'web-sim/runtime';\n${source.replace(/\bPlatform\.OS\b/g, '__webSimPlatform()')}`
        : source,
  }
}
