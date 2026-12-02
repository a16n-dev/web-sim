import { defineOverrides } from '../../src/node/overrides/define.ts'

export default defineOverrides('expo-splash-screen', [
  { versions: '>=0.27 <59', replace: './SplashScreen.ts', note: 'draws the splash from app.json until hidden' },
])
