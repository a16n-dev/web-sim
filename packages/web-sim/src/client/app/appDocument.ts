import { app, getState, subscribe } from '../../runtime/index.ts'
import rnwHash from 'react-native-web/dist/exports/StyleSheet/compiler/hash'
import { ANDROID_FONTS, installBundledFonts, installFonts } from './fonts.ts'

/**
 * The app's document is the device's screen: the frame is exactly the screen's size, so the window, the visual
 * viewport and `Dimensions` all report it. Text without a font family, or with one that has no glyph, falls back to
 * the platform's system font, as it does on the device (the react-native-web override points its font stack at
 * `--web-sim-system-font`). As on a phone, text can't be selected outside text fields (React Native's `selectable`
 * sets it back per Text), there are no focus rings, and a long press shows no callout.
 *
 * The screen itself never scrolls. `overflow: hidden` only hides the scrollbar: `scrollIntoView`, focusing an element
 * and a test tool reaching for one all still scroll the root, and a view laid out off the screen (a closed sheet
 * moved below it) then slides over the app. `overflow: clip` refuses every scroll.
 */
const { device } = getState()

if (device.platform === 'android') {
  const fonts = document.createElement('link')
  fonts.rel = 'stylesheet'
  fonts.href = ANDROID_FONTS
  document.head.append(fonts)
}

/** react-native-web's class for a style value, as its compiler names it in development. */
const rnwClass = (property: string, value: string) => `r-${property}-${rnwHash(property + value)}`

/**
 * Yoga measures a row's children against the width the row has, so text in a non-shrinking child wraps at the
 * screen's edge. CSS sizes a flex item at its longest unwrapped line, so the same child overflows the row, and a
 * centred row pushes it off the screen's left edge. `fit-content` is Yoga's measure: as wide as the content, at most
 * the space there is. `:where` keeps it below any width the app sets. An absolutely positioned child is left out: it
 * isn't a flex item, and with `left` and `right` set it spans the row, as it does in Yoga. Its position may be a class
 * or, from an animated style (Reanimated's), inline.
 */
const rows = [rnwClass('flexDirection', 'row'), rnwClass('flexDirection', 'row-reverse')].map((name) => `.${name}`).concat('[style*="flex-direction: row"]').join(', ')
const absolute = `.${rnwClass('position', 'absolute')}, [style*="position: absolute"]`

/**
 * Yoga also measures a column's children against the height the column has (when the column doesn't scroll), so a
 * view with `flexGrow` and no height, such as a screen's page container, is never taller than its parent, and a
 * ScrollView inside it is bounded and scrolls. CSS sizes that view at its content's full height (a `flex: 1` inside
 * it resolves its 0% basis to its content), and with React Native's `flexShrink: 0` it stays that tall: the
 * ScrollView grows to fit its content and never scrolls. `max-height: 100%` is Yoga's bound. Views with a height or
 * minimum height of their own, and absolutely positioned ones, keep theirs.
 *
 * react-native-web turns a `StyleSheet.create` style into classes and a style object written in place into an inline
 * style, so rows and growing views are matched both ways.
 */
const notColumns = [...rows.split(', '), `.${rnwClass('overflowY', 'auto')}`, `.${rnwClass('overflowY', 'scroll')}`].map((name) => `:not(${name})`).join('')
const growing = `:is([class*="r-flexGrow-"], [style*="flex-grow:"]:not([style*="flex-grow: 0;"])):not(${absolute}):not([class*="r-height-"]):not([class*="r-minHeight-"]):not([style*="height"])`

/**
 * A view with an `aspectRatio` and one of its width or height takes the other from the ratio, as Yoga sizes it. In CSS
 * a stretched cross size wins over the ratio, so `{ height: 100, aspectRatio: 2 }` in a column would span the column
 * instead of being 200 wide. `min-content` is the size through the ratio, and isn't stretched.
 */
const ratio = `:is([class*="r-aspectRatio-"], [style*="aspect-ratio"])`
const own = (property: string) => `:is([class*="r-${property}-"], [style^="${property}:"], [style*=" ${property}:"])`
const ratioWidth = `${ratio}${own('height')}:not(${own('width')})`
const ratioHeight = `${ratio}${own('width')}:not(${own('height')})`

/**
 * Every view in Yoga starts at `flexShrink: 0`; react-native-web gives its views that, but react-native-svg draws a
 * bare `<svg>`, which CSS lets shrink. An icon beside a label that truncates (`numberOfLines`) is squeezed narrower
 * than its `width`, and its drawing scales down to fit. `:where` keeps it below a `flexShrink` the app sets.
 */
const svg = ':not(svg) > svg'

const style = document.createElement('style')
style.textContent = `
html, body, #root { width: 100%; height: 100%; margin: 0; padding: 0; overflow: clip; }
html { overscroll-behavior: none; }
body { font-family: var(--web-sim-system-font); -webkit-font-smoothing: antialiased; -webkit-tap-highlight-color: transparent; overscroll-behavior: none; }
#root { display: flex; flex-direction: column; }
::-webkit-scrollbar { display: none; }
* {
  scrollbar-width: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;
}
*:focus, *:focus-visible { outline: none !important; }
input, textarea, [contenteditable='true'], [contenteditable=''] { user-select: text; -webkit-user-select: text; }
input, textarea, button, select { font-family: inherit; }
:where(${rows}) > :where(:not(${absolute})) { width: fit-content; }
:where(${notColumns}) > :where(${growing}) { max-height: 100%; }
:where(${ratioWidth}) { width: min-content; }
:where(${ratioHeight}) { height: min-content; }
:where(${svg}) { flex-shrink: 0; }
`
document.head.append(style)
installFonts(device.platform)
installBundledFonts(app().fonts?.[device.platform] ?? [])
document.documentElement.dataset.webSimPlatform = device.platform

/**
 * `prefers-color-scheme` answers with the app's appearance (the device's, unless the app pins one), so react-native-web's `Appearance` and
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
        return getState().appAppearance === scheme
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
    document.documentElement.style.colorScheme = getState().appAppearance
  }
  applyScheme()
  subscribe(applyScheme)
}

simulateColorScheme()
