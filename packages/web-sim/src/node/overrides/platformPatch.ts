import { existsSync } from 'node:fs'
import path from 'node:path'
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

const PLATFORM_IMAGE = /\brequire\(\s*(['"])(\.{1,2}\/[^'"]+)\.(png|jpe?g|gif|webp)\1\s*\)/g

/**
 * A dependency's source, for a file that sees the device's platform: `process.env.EXPO_OS` is read from the simulator
 * as the app runs, and an image with `.ios` / `.android` variants (`back-icon@3x.ios.png`) loads the device's one,
 * as Metro picks it. Both are decided when the app runs, not written in, so the pre-bundle is the same for both
 * platforms. `file` is the file's path, which relative image paths start from.
 */
export function devicePlatformSource(source: string, file: string): string {
  let body = source.replaceAll('process.env.EXPO_OS', '__webSimPlatform()')
  body = body.replace(PLATFORM_IMAGE, (whole: string, quote: string, stem: string, extension: string) => {
    const ios = platformVariant(file, stem, extension, 'ios')
    const android = platformVariant(file, stem, extension, 'android')
    if (ios === null && android === null) {
      return whole
    }
    const load = (variant: string | null) => (variant === null ? whole : `require(${quote}${variant}${quote})`)
    return `(__webSimPlatform() === 'ios' ? ${load(ios)} : __webSimPlatform() === 'android' ? ${load(android)} : ${whole})`
  })
  if (body === source) {
    return source
  }
  return /^\s*(import|export)\b/m.test(source)
    ? `import { platform as __webSimPlatform } from 'web-sim/runtime';\n${body}`
    : `var __webSimPlatform = require('web-sim/runtime').platform;\n${body}`
}

/** The sharpest of an image's variants for one platform, as a path from the importing file, or null. */
function platformVariant(file: string, stem: string, extension: string, platform: 'ios' | 'android'): string | null {
  for (const scale of ['@3x', '@2x', '@1x', '']) {
    const candidate = `${stem}${scale}.${platform}.${extension}`
    if (existsSync(path.resolve(path.dirname(file), candidate))) {
      return candidate
    }
  }
  return null
}
