import { getState, subscribe } from '../../runtime/index.ts'

const FONT_STACKS = {
  ios: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro", system-ui, "Helvetica Neue", "Apple Color Emoji", sans-serif',
  android: 'Roboto, "Google Sans", system-ui, "Noto Color Emoji", sans-serif',
}

/**
 * The app's document is the device's screen: the frame is exactly the screen's size, so the window, the visual
 * viewport and `Dimensions` all report it. Text without a font family, or with one that has no glyph, falls back to
 * the platform's system font, as it does on the device (the react-native-web override points its font stack at
 * `--web-sim-system-font`).
 */
const { device } = getState()

if (device.platform === 'android') {
  const fonts = document.createElement('link')
  fonts.rel = 'stylesheet'
  fonts.href = 'https://fonts.googleapis.com/css2?family=Roboto:wght@300;400;500;700&display=swap'
  document.head.append(fonts)
}

const style = document.createElement('style')
style.textContent = `
:root { --web-sim-system-font: ${FONT_STACKS[device.platform]}; }
html, body, #root { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; }
body { font-family: var(--web-sim-system-font); -webkit-font-smoothing: antialiased; -webkit-tap-highlight-color: transparent; overscroll-behavior: none; }
#root { display: flex; flex-direction: column; }
::-webkit-scrollbar { display: none; }
* { scrollbar-width: none; }
`
document.head.append(style)
document.documentElement.dataset.webSimPlatform = device.platform

/**
 * `prefers-color-scheme` answers with the simulated appearance, so react-native-web's `Appearance` and
 * `useColorScheme`, and any library that asks `matchMedia`, see it and hear when it changes. Other queries go to the
 * browser.
 */
function simulateColorScheme() {
  const browserMatchMedia = window.matchMedia.bind(window)
  window.matchMedia = (query: string): MediaQueryList => {
    const scheme = /prefers-color-scheme:\s*(dark|light)/.exec(query)?.[1]
    if (scheme === undefined) {
      return browserMatchMedia(query)
    }
    const listeners = new Set<(event: MediaQueryListEvent) => void>()
    const list = {
      media: query,
      onchange: null as ((event: MediaQueryListEvent) => void) | null,
      get matches() {
        return getState().appearance === scheme
      },
      addListener: (listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeListener: (listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
      dispatchEvent: () => true,
    }
    let last = list.matches
    subscribe(() => {
      if (list.matches === last) {
        return
      }
      last = list.matches
      const event = { matches: last, media: query } as MediaQueryListEvent
      listeners.forEach((listener) => listener(event))
      list.onchange?.(event)
    })
    return list as unknown as MediaQueryList
  }
  const applyScheme = () => {
    document.documentElement.style.colorScheme = getState().appearance
  }
  applyScheme()
  subscribe(applyScheme)
}

simulateColorScheme()
