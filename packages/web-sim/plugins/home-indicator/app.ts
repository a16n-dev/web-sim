import { plugin } from 'web-sim/runtime'
import { type HomeIndicatorState, INITIAL_HOME_INDICATOR } from './state.ts'

// A new run starts with no screen asking for auto-hide: the last run's screens went with its process.
plugin<HomeIndicatorState>('home-indicator', INITIAL_HOME_INDICATOR).set({ appAutoHidden: false })
