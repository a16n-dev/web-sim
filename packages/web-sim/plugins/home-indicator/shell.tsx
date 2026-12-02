import { LineSegmentIcon } from '@phosphor-icons/react'
import { defineShellPlugin, Field, Select } from 'web-sim/shell'
import { autoHides, HIDE_AFTER_MS, type HomeIndicatorState, indicatorShown, INITIAL_HOME_INDICATOR } from './state.ts'

const MODES = [
  { value: 'app', label: 'As the app asks' },
  { value: 'visible', label: 'Always visible' },
  { value: 'auto-hide', label: 'Auto-hide' },
  { value: 'hidden', label: 'Hidden' },
] as const

/** Brings an auto-hidden indicator back, as a touch on the screen does. */
function reveal(context: { state(): HomeIndicatorState; set(patch: Partial<HomeIndicatorState>): void }) {
  if (autoHides(context.state())) {
    context.set({ shown: true, shownSince: Date.now() })
  }
}

export default defineShellPlugin<HomeIndicatorState>({
  id: 'home-indicator',
  title: 'Home indicator',
  icon: LineSegmentIcon,
  platforms: ['ios'],
  initialState: INITIAL_HOME_INDICATOR,
  // The countdown's start changes with every touch: the shown/hidden changes are what the log needs.
  logIgnore: ['shownSince'],
  statusBar: (state) => ({ homeIndicator: { hidden: !indicatorShown(state) } }),
  onPress: reveal,
  actions: {
    /** Brings an auto-hidden indicator back for a few seconds, as a touch does. */
    reveal: (context) => {
      reveal(context)
      return context.state()
    },
  },
  setup: (context) => {
    // Auto-hide starting (the app asks, or the panel forces it) starts the countdown from a shown indicator; auto-hide
    // ending brings the indicator back for good.
    let wasAutoHiding = autoHides(context.state())
    context.set({ shown: true, shownSince: Date.now() })
    const unsubscribe = context.subscribe(() => {
      const autoHiding = autoHides(context.state())
      if (autoHiding !== wasAutoHiding) {
        wasAutoHiding = autoHiding
        context.set({ shown: true, shownSince: Date.now() })
      }
    })
    const timer = setInterval(() => {
      const state = context.state()
      if (autoHides(state) && state.shown && Date.now() - state.shownSince >= HIDE_AFTER_MS) {
        context.set({ shown: false })
      }
    }, 250)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  },
  Panel: ({ state, set }) => (
    <>
      <Field label="App asks to auto-hide" value={state.appAutoHidden ? 'Yes' : 'No'} />
      <Field label="Mode">
        <Select label="Home indicator mode" value={state.mode} options={[...MODES]} onChange={(mode) => set({ mode })} />
      </Field>
      <Field label="Now" value={indicatorShown(state) ? 'Shown' : 'Hidden'} />
    </>
  ),
})
