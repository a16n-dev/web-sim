import { defineOverrides } from '../../src/node/overrides/define.ts'

/**
 * Text in a font family without a glyph falls back to the system font on a device. A browser falls back to its
 * default font, so every family gets the simulated platform's system font after it, through a CSS variable the app
 * document sets per platform.
 */
const SYSTEM_FONT = "'var(--web-sim-system-font)'"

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
    note: 'system font, press timing, opacity, layout event target',
    patch: [
      {
        file: /^dist\/(cjs\/)?exports\/StyleSheet\/compiler\/createReactDOMStyle\.js$/,
        replace: (source) =>
          source
            .replace(/var SYSTEM_FONT_STACK = '[^']*';/, `var SYSTEM_FONT_STACK = ${SYSTEM_FONT};`)
            .replace(
              /(MONOSPACE_FONT_STACK;\s*\}\s*else\s*\{\s*resolvedStyle\[prop\] = )value;/,
              "$1value.indexOf(',') > -1 || value.indexOf('var(') > -1 ? value : value + ',' + SYSTEM_FONT_STACK;",
            )
            .replace('var value = style[prop];', `var value = style[prop];\n${clampOpacity('prop', 'value')}`)
            .replace('(style[prop], prop)', '(value, prop)'),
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
            .replace('  _activate(event) {', '  _activate(event) {\n    this._activatedAt = Date.now();')
            .replace(
              'var delayPressEnd = normalizeDelay(this._config.delayPressEnd);',
              'var delayPressEnd = Math.max(normalizeDelay(this._config.delayPressEnd), MIN_PRESS_DURATION_MS - (Date.now() - this._activatedAt));',
            ),
      },
      // React Native gives layout events the view as `target`; react-native-web only sets `nativeEvent.target`.
      {
        file: /^dist\/(cjs\/)?modules\/useElementLayout\/index\.js$/,
        replace: (source) =>
          source.replace(
            'onLayout(event);',
            "Object.defineProperty(event, 'target', { enumerable: true, get: () => entry.target });\n              onLayout(event);",
          ),
      },
    ],
  },
])
