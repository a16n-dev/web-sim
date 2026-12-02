import { defineOverrides } from '../../src/node/overrides/define.ts'

/**
 * On the web, Reanimated fades an exiting view out as an absolute copy: it moves the view's children into the copy
 * and places the copy by measuring its parent. The emptied view has already shrunk by then, so a parent that centres
 * its content moves, and the copy lands off by that much (a production app's rotating chat placeholder jumped up 13pt on every
 * change). Holding the view at its size until React removes it keeps the parent where it was drawn.
 */
const HOLD_SIZE = `const heldRect = element.getBoundingClientRect();
  element.style.width = heldRect.width + 'px';
  element.style.height = heldRect.height + 'px';
  element.style.flexShrink = '0';
  while (element.firstChild) {
    dummy.appendChild(element.firstChild);
  }`

export default defineOverrides('react-native-reanimated', [
  {
    versions: '>=4.7.1 <4.8',
    note: 'an exiting view keeps its size while its copy fades out, so a centring parent does not move it (tested on 4.7.1)',
    patch: [
      {
        file: 'lib/module/layoutReanimation/web/componentUtils.js',
        replace: (source) => source.replace('while (element.firstChild) {\n    dummy.appendChild(element.firstChild);\n  }', HOLD_SIZE),
      },
    ],
  },
])
