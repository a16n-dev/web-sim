import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('lottie-react-native', [
  {
    versions: '>=7.5 <7.6',
    note: "a still stand-in: the web build needs @lottiefiles/dotlottie-react, an optional peer apps rarely install",
    files: { 'lib/module/LottieView/index.web.js': './LottieView.tsx' },
  },
])
