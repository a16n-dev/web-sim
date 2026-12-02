import { plugin } from 'web-sim/runtime'
import { type BrightnessState, INITIAL_BRIGHTNESS } from './state.ts'

// A new run of the app holds no window brightness: Android's goes with the app's process.
plugin<BrightnessState>('brightness', INITIAL_BRIGHTNESS).set({ app: null })
