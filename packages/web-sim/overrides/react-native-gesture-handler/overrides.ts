import { defineOverrides } from '../../src/node/overrides/define.ts'

/**
 * A gesture that activates takes the touch from React Native's responders, as on a device, where the gesture
 * handler's root view cancels the JS touch: a Pressable under a pan that starts after a long press (a sortable list's
 * drag) gets `onPressOut` and no `onPress`. On the web the two systems don't know of each other, and
 * react-native-web presses on the browser's click, which still comes when the finger is let go over the row.
 * react-native-web hands its `terminateResponder` over as `__webSimTerminateResponder` (overrides/react-native-web).
 * Hover isn't a touch, so it takes nothing.
 */
const TAKE_TOUCH = `makeActive(handler) {
    if (handler.name !== 'HoverGestureHandler' && typeof window !== 'undefined' && window.__webSimTerminateResponder) {
      window.__webSimTerminateResponder();
    }`

export default defineOverrides('react-native-gesture-handler', [
  {
    versions: '>=3.3 <3.4',
    note: 'an activating gesture cancels the press under it, as on a device (tested on 3.3.0)',
    patch: [
      {
        file: 'lib/module/web/tools/GestureHandlerOrchestrator.js',
        replace: (source) => source.replace('makeActive(handler) {', TAKE_TOUCH),
      },
    ],
  },
])
