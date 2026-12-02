import { DeviceRotateIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Button, defineShellPlugin, Field, NumberField, Readout, Row, Slider } from 'web-sim/shell'
import { accelerometer, altitude, deviceMotion, gyroscope, magnetometer, type Phone, SHAKE_MS, STEPS_PER_SECOND, type Vector } from './sensors.ts'
import { INITIAL_MOTION, localDay, type MotionState, stepsToday } from './state.ts'

const TICK_MS = 1000 / STEPS_PER_SECOND

const POSES = [
  { label: 'Held', pitch: 70, roll: 0 },
  { label: 'Flat', pitch: 0, roll: 0 },
  { label: 'Upright', pitch: 90, roll: 0 },
  { label: 'Face down', pitch: 180, roll: 0 },
] as const

const fixed = (value: number, digits: number) => (Object.is(Math.round(value * 10 ** digits), -0) ? 0 : value).toFixed(digits)
const vector = (v: Vector, digits = 2) => `${fixed(v.x, digits)} ${fixed(v.y, digits)} ${fixed(v.z, digits)}`
const degrees = (radians: number) => `${Math.round((radians * 180) / Math.PI)}°`

/** Light from 1 to 100,000 lux on a log scale, so dim rooms get as much of the slider as daylight. */
const toSlider = (lux: number) => Math.log10(Math.max(1, lux))
const fromSlider = (value: number) => Math.round(10 ** value)

export default defineShellPlugin<MotionState>({
  id: 'motion',
  title: 'Motion',
  icon: DeviceRotateIcon,
  initialState: INITIAL_MOTION,
  actions: {
    /** A few hundred ms of strong acceleration side to side, as apps' shake-to-undo listens for. */
    shake: (context) => {
      context.set({ shakeUntil: Date.now() + SHAKE_MS })
      return context.state()
    },
    /** Walks for `seconds` (default 10): the accelerometer bobs and the pedometer counts two steps a second. */
    walk: (context, args) => {
      const { seconds = 10 } = (args ?? {}) as { seconds?: number }
      context.set({ walkUntil: Date.now() + seconds * 1000 })
      return context.state()
    },
    /** Stops a walk or a shake. */
    stop: (context) => {
      context.set({ walkUntil: 0, shakeUntil: 0 })
      return context.state()
    },
    /** Adds `count` steps to today's. */
    steps: (context, args) => {
      const { count } = args as { count: number }
      const now = Date.now()
      context.set({ steps: stepsToday(context.state(), now) + count, stepsDay: localDay(now) })
      return context.state()
    },
  },
  setup: (context) => {
    const timer = setInterval(() => {
      const state = context.state()
      const now = Date.now()
      const today = localDay(now)
      if (state.stepsDay !== today) {
        // A new day starts from none; a count never given a day is today's.
        context.set({ steps: stepsToday(state, now), stepsDay: today })
      }
      if (now < state.walkUntil) {
        context.set({ steps: context.state().steps + 1 })
      }
    }, TICK_MS)
    return () => clearInterval(timer)
  },
  Panel: ({ state, set, run, sim }) => {
    const now = useNow(state.walkUntil > Date.now() || state.shakeUntil > Date.now() ? 250 : 1000)
    const phone: Phone = { platform: sim.device.platform, orientation: sim.orientation }
    const motion = deviceMotion(state, phone, now)
    const walking = now < state.walkUntil
    return (
      <>
        <Field label="Pitch" value={`${state.pitch}°`}>
          <Slider label="Pitch" value={state.pitch} min={-180} max={180} step={1} onChange={(pitch) => set({ pitch })} />
        </Field>
        <Field label="Roll" value={`${state.roll}°`}>
          <Slider label="Roll" value={state.roll} min={-180} max={180} step={1} onChange={(roll) => set({ roll })} />
        </Field>
        <Field label="Heading" value={`${state.yaw}°`}>
          <Slider label="Heading" value={state.yaw} min={0} max={359} step={1} onChange={(yaw) => set({ yaw })} />
        </Field>
        <Row>
          {POSES.map((pose) => (
            <Button key={pose.label} pressed={state.pitch === pose.pitch && state.roll === pose.roll} onClick={() => set({ pitch: pose.pitch, roll: pose.roll })}>
              {pose.label}
            </Button>
          ))}
        </Row>
        <Row>
          <Button title="Shake the phone" pressed={now < state.shakeUntil} onClick={() => run('shake')}>
            Shake
          </Button>
          {walking ? (
            <Button title="Stop walking" pressed onClick={() => run('stop')}>
              Stop walk · {Math.ceil((state.walkUntil - now) / 1000)} s
            </Button>
          ) : (
            <Button title="Walk for 10 seconds" onClick={() => run('walk', { seconds: 10 })}>
              Walk 10 s
            </Button>
          )}
        </Row>
        <NumberField label="Steps today" value={stepsToday(state, now)} onChange={(steps) => set({ steps: Math.max(0, Math.round(steps)), stepsDay: localDay(Date.now()) })} />
        <Field label="Pressure" value={`${state.pressure.toFixed(1)} hPa · ${Math.round(altitude(state.pressure))} m`}>
          <Slider label="Pressure" value={state.pressure} min={850} max={1085} step={0.25} onChange={(pressure) => set({ pressure })} />
        </Field>
        {sim.device.platform === 'android' && (
          <Field label="Light" value={`${state.lux.toLocaleString()} lx`}>
            <Slider label="Light" value={toSlider(state.lux)} min={0} max={5} step={0.01} onChange={(value) => set({ lux: fromSlider(value) })} />
          </Field>
        )}
        <Readout
          rows={[
            ['Accelerometer g', vector(accelerometer(state, phone, now))],
            ['Gyroscope rad/s', vector(gyroscope(state, phone, now))],
            ['Magnetometer µT', vector(magnetometer(state, phone), 1)],
            ['Attitude', `${degrees(motion.rotation.alpha)} ${degrees(motion.rotation.beta)} ${degrees(motion.rotation.gamma)}`],
          ]}
        />
      </>
    )
  },
})

/** The time, refreshed every `ms`, for the live readings. */
function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(timer)
  }, [ms])
  return now
}
