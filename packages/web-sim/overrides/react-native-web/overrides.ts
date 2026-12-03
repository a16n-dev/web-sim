import { defineOverrides } from '../../src/node/overrides/define.ts'

/**
 * Font families resolve as on the simulated platform: `System`, Android's `normal`, `sans-serif-medium` and
 * `monospace`, iOS's `ui-rounded`, and the system font as the fallback for any family without a glyph, where a
 * browser would fall back to Times. The app document defines `__webSimFontFamily` per platform
 * (`src/client/app/fonts.ts`).
 */
const FONT_FAMILY = `} else if (prop === 'fontFamily') {
      resolvedStyle[prop] = typeof window !== 'undefined' && window.__webSimFontFamily ? window.__webSimFontFamily(value) : value;
    } else if (prop === 'textDecorationLine') {`

/**
 * React Native clamps opacity to between 0 and 1. The browser drops a value outside that range, or NaN, and draws
 * the element opaque: a sheet's backdrop that divides by a height starting at 0 flashes.
 */
function clampOpacity(prop: string, value: string): string {
  return `if (${prop} === 'opacity' && typeof ${value} === 'number') {
  ${value} = Number.isFinite(${value}) ? Math.min(1, Math.max(0, ${value})) : 0;
}`
}

export default defineOverrides('react-native-web', [
  {
    versions: '>=0.19 <0.22',
    note: 'system font, flex: 0, press timing, paged scroll view children, Appearance.setColorScheme, TextInput keyboardAppearance and clearButtonMode, scrolling or an activating gesture cancels a press, opacity, layout events when a view moves or mounts at zero size, and their target, iOS overscroll and pull to refresh (src/client/app/touch.ts)',
    files: {
      'dist/exports/RefreshControl/index.js': './RefreshControl.tsx',
      'dist/modules/useElementLayout/index.js': './useElementLayout.ts',
    },
    patch: [
      {
        file: /^dist\/(cjs\/)?exports\/StyleSheet\/compiler\/createReactDOMStyle\.js$/,
        replace: (source) =>
          source
            .replace("var SYSTEM_FONT_STACK = '", "var SYSTEM_FONT_STACK = 'var(--web-sim-system-font),")
            .replace(/\} else if \(prop === 'fontFamily'\) \{[\s\S]*?\} else if \(prop === 'textDecorationLine'\) \{/, FONT_FAMILY)
            .replace('var value = style[prop];', `var value = style[prop];\n${clampOpacity('prop', 'value')}`)
            .replace('(style[prop], prop)', '(value, prop)')
            // `flex: 0` is Yoga's: inflexible, sized by its own size or content (`0 0 auto`). CSS's `flex: 0` is
            // `0 1 0%`, which collapses a view with no height to nothing.
            .replace(/if \(value === -1\) \{/, 'if (value === 0) {\n        resolvedStyle.flexGrow = 0;\n        resolvedStyle.flexShrink = 0;\n        resolvedStyle.flexBasis = \'auto\';\n      } else if (value === -1) {'),
      },
      // React Native styles gradients with `experimental_backgroundImage`, which is not a CSS property.
      {
        file: /^dist\/(cjs\/)?exports\/StyleSheet\/preprocess\.js$/,
        replace: (source) =>
          source
            .replace('var _value = originalValue;', `var _value = originalValue;\n${clampOpacity('prop', '_value')}`)
            .replace(
              'var prop = PROPERTIES_STANDARD[originalProp] || originalProp;',
              "var prop = originalProp === 'experimental_backgroundImage' ? 'backgroundImage' : PROPERTIES_STANDARD[originalProp] || originalProp;",
            ),
      },
      // A press shows at once and lasts at least 130ms, as on a device. react-native-web waits 50ms before showing
      // it and ends it on release, so a quick tap never draws as pressed.
      {
        file: /^dist\/(cjs\/)?modules\/usePressEvents\/PressResponder\.js$/,
        replace: (source) =>
          source
            .replace('var DEFAULT_LONG_PRESS_DELAY_MS = 450; // 500 - 50', 'var DEFAULT_LONG_PRESS_DELAY_MS = 500;')
            .replace('var DEFAULT_PRESS_DELAY_MS = 50;', 'var DEFAULT_PRESS_DELAY_MS = 0;\nvar MIN_PRESS_DURATION_MS = 130;')
            .replace('  _activate(event) {', '  _activate(event) {\n    this._activatedAt = performance.now();')
            .replace(
              'var delayPressEnd = normalizeDelay(this._config.delayPressEnd);',
              'var delayPressEnd = Math.max(normalizeDelay(this._config.delayPressEnd), MIN_PRESS_DURATION_MS - (performance.now() - this._activatedAt));',
            )
            // A press the responder system took away (a list scrolling under the finger) is cancelled, as on a
            // device. react-native-web presses on the browser's click, which still comes when the pointer is let go
            // over the element it went down on, so a drag that scrolls and comes back would press.
            .replace('this._selectionTerminated = false;', 'this._selectionTerminated = false;\n      this._terminated = false;')
            .replace(
              "if (event.nativeEvent.type === 'selectionchange') {",
              "this._terminated = true;\n        if (event.nativeEvent.type === 'selectionchange') {",
            )
            .replace(
              'if (this._longPressDispatched || this._selectionTerminated) {',
              'if (this._longPressDispatched || this._selectionTerminated || this._terminated) {',
            ),
      },
      // A gesture handler's gesture that activates cancels the press under it (overrides/react-native-gesture-handler).
      {
        file: /^dist\/(cjs\/)?modules\/useResponderEvents\/ResponderSystem\.js$/,
        replace: (source) =>
          `${source}\nif (typeof window !== 'undefined') {\n  window.__webSimTerminateResponder = terminateResponder;\n}\n`,
      },
      // A scroll view's `keyboardShouldPersistTaps` goes on its element, for the keyboard plugin's taps
      // (plugins/keyboard/taps.ts). `true` and `false` are its old spellings of `always` and `never`. So do
      // `bounces` and `alwaysBounceVertical`, for iOS's overscroll (src/client/app/touch.ts): `none` never bounces,
      // `content` only when there is more to scroll.
      {
        file: /^dist\/(cjs\/)?exports\/ScrollView\/index\.js$/,
        replace: (source) =>
          source.replace(
            /var props = (.*)\(\{\}, other\), \{\}, \{/,
            "var persistTaps = this.props.keyboardShouldPersistTaps;\n    var props = $1({}, other), {}, {\n      dataSet: Object.assign({}, other.dataSet, { keyboardShouldPersistTaps: persistTaps === true ? 'always' : persistTaps === false || persistTaps == null ? 'never' : persistTaps, webSimBounce: other.bounces === false ? 'none' : other.alwaysBounceVertical === false ? 'content' : undefined }),",
          ),
      },
      // With `pagingEnabled` react-native-web wraps each child in a view for `scroll-snap-align`, which React
      // Native doesn't. The wrapper is a column, so in a horizontal list the child no longer stretches to the list's
      // height and a page sized `height: '100%'` (a carousel's) comes out 0 tall. Laid out along the scroll
      // direction, the wrapper passes the stretch through. It is marked `data-web-sim-page`, so a page's onLayout
      // measures from the list's content, as React Native's does, not from the wrapper (useElementLayout.ts).
      {
        file: /^dist\/(cjs\/)?exports\/ScrollView\/index\.js$/,
        replace: (source) =>
          source.replace(
            'pagingEnabled && styles.pagingEnabledChild]',
            "pagingEnabled && styles.pagingEnabledChild, pagingEnabled && horizontal && { flexDirection: 'row' }],\n          dataSet: pagingEnabled && !isSticky ? { webSimPage: 'true' } : undefined",
          ),
      },
      // A text input's `keyboardAppearance` goes on its element, for the keyboard plugin to draw the keyboard light
      // or dark (plugins/keyboard/fields.ts), and its `clearButtonMode`, for iOS's clear button
      // (src/client/app/clearButton.ts). react-native-web drops both.
      {
        file: /^dist\/(cjs\/)?exports\/TextInput\/index\.js$/,
        replace: (source) =>
          source.replace(
            'supportedProps.inputMode = _inputMode;',
            "supportedProps.inputMode = _inputMode;\n  if (props.keyboardAppearance != null) {\n    supportedProps.dataSet = Object.assign({}, supportedProps.dataSet, { keyboardAppearance: props.keyboardAppearance });\n  }\n  if (props.clearButtonMode != null && props.clearButtonMode !== 'never' && !multiline) {\n    supportedProps.dataSet = Object.assign({}, supportedProps.dataSet, { clearButtonMode: props.clearButtonMode });\n  }",
          ),
      },
      // `Appearance.setColorScheme`, which react-native-web lacks, pins the app's appearance as it does on a device:
      // `prefers-color-scheme` in the app's frame, and so `getColorScheme` and its listeners, follow it, and so do the
      // keyboard and the status bar's `auto` (src/client/shell/host.ts).
      {
        file: /^dist\/(cjs\/)?exports\/Appearance\/index\.js$/,
        replace: (source) =>
          source.replace(
            'var Appearance = {',
            `var Appearance = {
  setColorScheme(scheme) {
    var host = window.__webSimHost || (window.parent !== window ? window.parent.__webSimHost : undefined);
    if (host && host.setAppColorScheme) {
      host.setAppColorScheme(scheme === 'light' || scheme === 'dark' ? scheme : null);
    }
  },`,
          ),
      },
      // Past an end on iOS the list is drawn with space before or after its content, which its offset and size
      // leave out, so the offset goes below zero or past the end as on a device.
      {
        file: /^dist\/(cjs\/)?exports\/ScrollView\/ScrollViewBase\.js$/,
        replace: (source) =>
          source
            .replace('return e.target.scrollTop;', 'return e.target.scrollTop - (e.target.__webSimPadTop || 0);')
            .replace(
              'return e.target.scrollHeight;',
              'return e.target.scrollHeight - (e.target.__webSimPadTop || 0) - (e.target.__webSimPadBottom || 0);',
            ),
      },
      // React Native gives layout events the view as `target`; react-native-web only sets `nativeEvent.target`. The
      // module build is replaced outright (useElementLayout.ts); this is for the CommonJS one.
      {
        file: /^dist\/cjs\/modules\/useElementLayout\/index\.js$/,
        replace: (source) =>
          source.replace(
            'onLayout(event);',
            "Object.defineProperty(event, 'target', { enumerable: true, get: () => entry.target });\n              onLayout(event);",
          ),
      },
    ],
  },
])
