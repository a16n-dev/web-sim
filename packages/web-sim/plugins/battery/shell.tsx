import { BatteryMediumIcon } from '@phosphor-icons/react'
import { defineShellPlugin, Field, Segmented, Slider, Toggle } from 'web-sim/shell'
import { type BatteryState, INITIAL_BATTERY } from './state.ts'

type Animation = { to: number; seconds?: number }

export default defineShellPlugin<BatteryState>({
  id: 'battery',
  title: 'Battery',
  icon: BatteryMediumIcon,
  initialState: INITIAL_BATTERY,
  statusBar: (state) => ({
    battery: { level: state.level, charging: state.power !== 'unplugged', lowPower: state.lowPowerMode },
  }),
  actions: {
    /** Moves the level to `to` over `seconds` (default 10), a percent at a time, as a draining or charging phone. */
    animate: (context, args) => {
      const { to, seconds = 10 } = args as Animation
      const from = context.state().level
      const steps = Math.max(1, Math.round(Math.abs(to - from) * 100))
      return new Promise<BatteryState>((resolve) => {
        let step = 0
        const timer = setInterval(() => {
          step += 1
          const level = Math.round((from + ((to - from) * step) / steps) * 100) / 100
          context.set({ level, power: level >= 1 && context.state().power !== 'unplugged' ? 'full' : context.state().power })
          if (step >= steps) {
            clearInterval(timer)
            resolve(context.state())
          }
        }, (seconds * 1000) / steps)
      })
    },
  },
  Panel: ({ state, set, sim }) => (
    <>
      <Field label="Level" value={`${Math.round(state.level * 100)}%`}>
        <Slider label="Battery level" value={state.level} onChange={(level) => set({ level, power: level < 1 && state.power === 'full' ? 'charging' : state.power })} />
      </Field>
      <Segmented
        label="Power"
        value={state.power}
        options={[
          { value: 'unplugged', label: 'Unplugged' },
          { value: 'charging', label: 'Charging' },
          { value: 'full', label: 'Full' },
        ]}
        onChange={(power) => set(power === 'full' ? { power, level: 1 } : { power })}
      />
      <Toggle label={sim.device.platform === 'ios' ? 'Low Power Mode' : 'Battery Saver'} checked={state.lowPowerMode} onChange={(lowPowerMode) => set({ lowPowerMode })} />
      {sim.device.platform === 'android' && (
        <Toggle label="Battery optimisation" checked={state.optimized} onChange={(optimized) => set({ optimized })} />
      )}
    </>
  ),
})
