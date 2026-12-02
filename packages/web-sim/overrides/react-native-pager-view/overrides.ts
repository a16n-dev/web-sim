import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('react-native-pager-view', [
  {
    versions: '>=9 <10',
    note: 'pages side by side, swiped by dragging and snapped like ViewPager2 / UIPageViewController; without it every page draws on top of the others',
    files: { 'lib/module/PagerViewNativeComponent.ts': './PagerViewNativeComponent.tsx' },
  },
])
