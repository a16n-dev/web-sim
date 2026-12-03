import type { Platform } from '../../devices/types.ts'
import type { BundledFont } from '../../runtime/index.ts'

declare global {
  interface Window {
    __webSimFontFamily?: (family: string) => string
  }
}

const SYSTEM = {
  ios: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", system-ui, "Helvetica Neue", "Apple Color Emoji", sans-serif',
  android: 'Roboto, "Google Sans", system-ui, "Noto Color Emoji", sans-serif',
}

/**
 * Family names the platform knows that a browser does not, or knows differently. Android names its families by
 * role; iOS's `ui-*` designs are Safari-only, so Chrome is given the fonts behind them, where installed.
 */
const ALIASES: Record<Platform, Record<string, string>> = {
  ios: {
    'system-ui': SYSTEM.ios,
    'ui-rounded': '"SF Pro Rounded", ui-rounded',
    'ui-serif': '"New York", ui-serif, Georgia, serif',
    'ui-monospace': '"SF Mono", ui-monospace, Menlo, monospace',
    monospace: '"SF Mono", Menlo, monospace',
    'Courier New': '"Courier New", Courier, monospace',
  },
  android: {
    normal: 'Roboto',
    'sans-serif': 'Roboto',
    'sans-serif-light': 'Roboto',
    'sans-serif-thin': 'Roboto',
    'sans-serif-medium': 'Roboto',
    'sans-serif-black': 'Roboto',
    'sans-serif-condensed': '"Roboto Condensed", Roboto',
    serif: '"Noto Serif", serif',
    monospace: '"Roboto Mono", "Droid Sans Mono", monospace',
    'system-ui': SYSTEM.android,
  },
}

/** Fonts the Android system ships, loaded so Android's family names have something to draw with. */
export const ANDROID_FONTS =
  'https://fonts.googleapis.com/css2?family=Roboto:wght@100;300;400;500;700;900&family=Roboto+Mono:wght@400;500;700&family=Roboto+Condensed:wght@400;700&family=Noto+Serif:wght@400;700&display=swap'

export function installFonts(platform: Platform): void {
  const aliases = ALIASES[platform]
  document.documentElement.style.setProperty('--web-sim-system-font', SYSTEM[platform])
  window.__webSimFontFamily = (value: string) => {
    const families = value
      .split(/\s*,\s*/)
      .map((family) => family.replace(/^["']|["']$/g, ''))
      .map((family) => (family === 'System' ? 'var(--web-sim-system-font)' : (aliases[family] ?? quote(family))))
    return `${families.join(', ')}, var(--web-sim-system-font)`
  }
}

function quote(family: string): string {
  return /^[\w-]+$/.test(family) ? family : `"${family}"`
}

/**
 * The fonts the app's native build embeds, as `@font-face` rules under the names the platform gives them. A face
 * declared here wins over a font of the same name installed on the computer, so the app draws the same everywhere.
 */
export function installBundledFonts(faces: BundledFont[]): void {
  if (faces.length === 0) {
    return
  }
  const style = document.createElement('style')
  style.dataset.webSimFonts = ''
  style.textContent = faces
    .map((face) => `@font-face { font-family: ${JSON.stringify(face.family)}; src: url(${JSON.stringify(face.url)}); font-weight: ${face.weight}; font-style: ${face.style}; font-display: block; }`)
    .join('\n')
  document.head.append(style)
}
