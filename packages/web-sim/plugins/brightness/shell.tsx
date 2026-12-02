import { SunDimIcon } from '@phosphor-icons/react'
import { Button, defineShellPlugin, Field, Row, Segmented, Slider } from 'web-sim/shell'
import { type BrightnessState, INITIAL_BRIGHTNESS, screenLevel } from './state.ts'

const percent = (level: number) => `${Math.round(level * 100)}%`

export default defineShellPlugin<BrightnessState>({
  id: 'brightness',
  title: 'Brightness',
  icon: SunDimIcon,
  initialState: INITIAL_BRIGHTNESS,
  // The drawn screen at half brightness is the shell's own; lower darkens it, higher lifts it a little.
  screen: (state, sim) => {
    const level = screenLevel(state, sim.device.platform)
    return level === 0.5 ? {} : { filter: `brightness(${level < 0.5 ? 0.3 + 1.4 * level : 1 + (level - 0.5) * 0.3})` }
  },
  actions: {
    /** Android: drops the app's window brightness, as `restoreSystemBrightnessAsync` does. */
    restore: (context) => {
      context.set({ app: null })
      return context.state()
    },
  },
  Panel: ({ state, set, run, sim }) => {
    const android = sim.device.platform === 'android'
    return (
      <>
        <Field label="System" value={percent(state.system)}>
          <Slider label="System brightness" value={state.system} onChange={(system) => set({ system })} />
        </Field>
        {android && (
          <Segmented
            label="Mode"
            value={state.mode}
            options={[
              { value: 'automatic', label: 'Automatic' },
              { value: 'manual', label: 'Manual' },
            ]}
            onChange={(mode) => set({ mode })}
          />
        )}
        <Field label={android ? 'App window' : 'Set by app'} value={state.app === null ? 'None' : percent(state.app)}>
          {android && state.app !== null && (
            <Row>
              <Button title="Restore the system brightness" onClick={() => run('restore')}>
                Restore
              </Button>
            </Row>
          )}
        </Field>
        <Field label="Screen" value={percent(screenLevel(state, sim.device.platform))} />
      </>
    )
  },
})
