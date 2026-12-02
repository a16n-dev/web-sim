import { ClockIcon } from '@phosphor-icons/react'
import { useEffect, useReducer } from 'react'
import {
  clockTime,
  fromWallTime,
  phoneLanguage,
  phoneTimeZone,
  phoneUses24HourClock,
  REAL_CLOCK,
  wallTimeInput,
} from 'web-sim/runtime'
import { Button, defineShellPlugin, Field, Readout, Row, Select, TextField, type PluginContext } from 'web-sim/shell'
import { type ClockState, INITIAL_CLOCK, RATES } from './state.ts'

type Context = PluginContext<ClockState>

const UNITS = { ms: 1, seconds: 1000, minutes: 60_000, hours: 3_600_000, days: 86_400_000 } as const

/** A wall-clock time with no offset: `2026-12-25`, `2026-12-25T08:00`, `2026-12-25 08:00:30.5`. */
const WALL_TIME = /^\s*(\d{4,6})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?\s*$/

/** A time as `set` takes it: ms since the epoch, an ISO string with an offset, or one without, read in the phone's zone. */
export function parseTime(time: unknown, timeZone: string): number {
  if (typeof time === 'number' && Number.isFinite(time)) {
    return time
  }
  if (typeof time === 'string') {
    const wall = WALL_TIME.exec(time)
    if (wall !== null) {
      const [, year, month, day, hours = '0', minutes = '0', seconds = '0', fraction = '0'] = wall
      const ms = Number(fraction.padEnd(3, '0'))
      return fromWallTime(timeZone, Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes), Number(seconds), ms))
    }
    const parsed = Date.parse(time)
    if (!Number.isNaN(parsed)) {
      return parsed
    }
  }
  throw new Error(`Can't read the time ${JSON.stringify(time)}: give ms since the epoch or an ISO string, such as "2026-12-25T08:00"`)
}

/** `advance`'s amount: `{hours: 1}`, `{days: 1, minutes: 30}`, or a number of ms. */
function amount(args: unknown): number {
  if (typeof args === 'number') {
    return args
  }
  const given = (args ?? {}) as Record<string, unknown>
  let total = 0
  for (const [unit, size] of Object.entries(UNITS)) {
    const value = given[unit]
    if (value !== undefined) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new Error(`advance: ${unit} must be a number`)
      }
      total += value * size
    }
  }
  if (Object.keys(given).some((key) => !(key in UNITS))) {
    throw new Error(`advance takes ${Object.keys(UNITS).join(', ')}`)
  }
  return total
}

/** Moves the clock to `time`, keeping its speed and whether it's frozen. */
function moveTo(context: Context, time: number) {
  context.set({ anchorReal: Date.now(), anchorPhone: time })
  return report(context)
}

function report(context: Context) {
  const state = context.state()
  return { time: new Date(clockTime(state, Date.now())).toISOString(), frozen: state.frozen, rate: state.rate }
}

function isReal(state: ClockState): boolean {
  return !state.frozen && state.rate === 1 && state.anchorPhone === state.anchorReal
}

function formatted(time: number, options: Intl.DateTimeFormatOptions): string {
  try {
    return new Intl.DateTimeFormat(phoneLanguage(), { timeZone: phoneTimeZone(), ...options }).format(time)
  } catch {
    return new Date(time).toISOString()
  }
}

/** How far the phone's clock is from the real time: `2 d 3 h ahead`. */
function drift(ms: number): string {
  const total = Math.round(Math.abs(ms) / 1000)
  if (total < 1) {
    return 'In step'
  }
  const parts: [number, string][] = [
    [Math.floor(total / 86_400), 'd'],
    [Math.floor((total % 86_400) / 3600), 'h'],
    [Math.floor((total % 3600) / 60), 'min'],
    [total % 60, 's'],
  ]
  const shown = parts.filter(([value]) => value > 0).slice(0, 2)
  return `${shown.map(([value, unit]) => `${value} ${unit}`).join(' ')} ${ms > 0 ? 'ahead' : 'behind'}`
}

/** Re-renders while the clock runs: often enough for its seconds. */
function useTick(running: boolean) {
  const [, tick] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    if (!running) {
      return
    }
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [running])
}

function rateLabel(rate: number): string {
  return rate === 1 ? 'Real speed (1×)' : `${rate}×`
}

export default defineShellPlugin<ClockState>({
  id: 'clock',
  title: 'Clock',
  icon: ClockIcon,
  initialState: INITIAL_CLOCK,
  actions: {
    /** Sets the time: `{time}` as ms or an ISO string; without an offset, it's read in the phone's time zone. */
    set: (context, args) => {
      const time = typeof args === 'object' && args !== null ? (args as { time?: unknown }).time : args
      return moveTo(context, parseTime(time, phoneTimeZone()))
    },
    /** Moves the clock on (or back, with negative amounts): `{ms?, seconds?, minutes?, hours?, days?}`. */
    advance: (context, args) => moveTo(context, clockTime(context.state(), Date.now()) + amount(args)),
    freeze: (context) => {
      const state = context.state()
      if (!state.frozen) {
        const real = Date.now()
        context.set({ frozen: true, anchorReal: real, anchorPhone: clockTime(state, real) })
      }
      return report(context)
    },
    resume: (context) => {
      if (context.state().frozen) {
        context.set({ frozen: false, anchorReal: Date.now() })
      }
      return report(context)
    },
    /** Runs the clock at `{rate}` phone seconds per real second. */
    rate: (context, args) => {
      const rate = typeof args === 'number' ? args : (args as { rate?: unknown } | null)?.rate
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
        throw new Error('rate takes {rate}: a number above 0')
      }
      const state = context.state()
      const real = Date.now()
      context.set({ rate, anchorReal: real, anchorPhone: clockTime(state, real) })
      return report(context)
    },
    /** Back to the real time, running at real speed. */
    reset: (context) => {
      context.set({ ...REAL_CLOCK })
      return report(context)
    },
  },
  /**
   * `web-sim set clock frozen=true` or `rate=60` changes the clock from now, as the actions do: the anchor moves to
   * the time it read at the change, so the time doesn't jump.
   */
  setup: (context) => {
    let previous = context.state()
    return context.subscribe(() => {
      const next = context.state()
      const last = previous
      previous = next
      const anchored = next.anchorReal !== last.anchorReal || next.anchorPhone !== last.anchorPhone
      if (!anchored && (next.frozen !== last.frozen || next.rate !== last.rate)) {
        const real = Date.now()
        context.set({ anchorReal: real, anchorPhone: clockTime(last, real) })
      }
    })
  },
  Panel: ({ state, run }) => {
    useTick(!state.frozen)
    const now = clockTime(state, Date.now())
    const zone = phoneTimeZone()
    const hourCycle = phoneUses24HourClock() ? 'h23' : 'h12'
    const rates = RATES.includes(state.rate) ? RATES : [...RATES, state.rate].sort((a, b) => a - b)
    const status = state.frozen ? 'Frozen' : isReal(state) ? 'Real time' : state.rate === 1 ? 'Running' : `Running at ${state.rate}×`
    return (
      <>
        <Field label="Phone time" value={status}>
          <Readout
            rows={[
              ['Date', formatted(now, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })],
              ['Time', formatted(now, { hour: 'numeric', minute: '2-digit', second: '2-digit', hourCycle })],
              ['Time zone', zone.replace(/_/g, ' ')],
              ['Real time', drift(now - Date.now())],
            ]}
          />
        </Field>
        <Field label="Set date and time">
          <TextField label="Set date and time" type="datetime-local" value={wallTimeInput(now, zone)} onChange={(value) => value !== '' && run('set', { time: value })} />
        </Field>
        <Row>
          <Button pressed={state.frozen} onClick={() => run(state.frozen ? 'resume' : 'freeze')}>
            {state.frozen ? 'Resume' : 'Freeze'}
          </Button>
          <Button onClick={() => run('advance', { hours: 1 })}>+1 hour</Button>
          <Button onClick={() => run('advance', { days: 1 })}>+1 day</Button>
        </Row>
        <Field label="Speed">
          <Select
            label="Speed"
            value={String(state.rate)}
            options={rates.map((rate) => ({ value: String(rate), label: rateLabel(rate) }))}
            onChange={(rate) => run('rate', { rate: Number(rate) })}
          />
        </Field>
        <Row>
          <Button disabled={isReal(state)} onClick={() => run('reset')}>
            Reset to real time
          </Button>
        </Row>
      </>
    )
  },
})
