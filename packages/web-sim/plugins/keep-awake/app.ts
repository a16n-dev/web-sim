import { plugin } from 'web-sim/runtime'
import { INITIAL_KEEP_AWAKE, type KeepAwakeState } from './state.ts'

// A new run of the app holds no keep-awake: the last run's went with its process.
plugin<KeepAwakeState>('keep-awake', INITIAL_KEEP_AWAKE).set({ tags: [] })
