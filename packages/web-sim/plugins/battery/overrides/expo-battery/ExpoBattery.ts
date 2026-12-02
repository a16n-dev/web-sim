import { platform, plugin } from 'web-sim/runtime'
import { type BatteryState as Battery, INITIAL_BATTERY } from '../../state.ts'

/** `BatteryState` from `Battery.types`. */
const BatteryState = { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 } as const

const POWER = { unplugged: BatteryState.UNPLUGGED, charging: BatteryState.CHARGING, full: BatteryState.FULL } as const

const EVENTS = {
  level: 'Expo.batteryLevelDidChange',
  state: 'Expo.batteryStateDidChange',
  power: 'Expo.powerModeDidChange',
} as const

type Listener = (event: Record<string, unknown>) => void

const battery = () => plugin<Battery>('battery', INITIAL_BATTERY)

/**
 * `ExpoBattery`, reporting the battery panel. Each change in the panel reaches the matching listeners.
 */
const ExpoBattery = {
  isSupported: true,
  async getBatteryLevelAsync() {
    return battery().get().level
  },
  async getBatteryStateAsync() {
    return POWER[battery().get().power]
  },
  async isLowPowerModeEnabledAsync() {
    return battery().get().lowPowerMode
  },
  ...(platform() === 'android'
    ? {
        async isBatteryOptimizationEnabledAsync() {
          return battery().get().optimized
        },
      }
    : {}),
  addListener(eventName: string, listener: Listener) {
    const remove = battery().watch((next, previous) => {
      if (eventName === EVENTS.level && next.level !== previous.level) {
        listener({ batteryLevel: next.level })
      } else if (eventName === EVENTS.state && next.power !== previous.power) {
        listener({ batteryState: POWER[next.power] })
      } else if (eventName === EVENTS.power && next.lowPowerMode !== previous.lowPowerMode) {
        listener({ lowPowerMode: next.lowPowerMode })
      }
    })
    return { remove }
  },
  removeAllListeners() {},
  startObserving() {},
  stopObserving() {},
}

export default ExpoBattery
