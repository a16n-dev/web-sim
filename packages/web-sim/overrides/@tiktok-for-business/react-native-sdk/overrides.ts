import { defineOverrides } from '../../../src/node/overrides/define.ts'

export default defineOverrides('@tiktok-for-business/react-native-sdk', [
  {
    versions: '>=0.1.3 <0.2',
    note: 'calls answered and logged as analytics events, sending nothing; the package has no web build',
    files: { 'lib/module/NativeTiktokBusinessReactNativeSdk.js': './NativeTiktokSdk.ts' },
  },
])
