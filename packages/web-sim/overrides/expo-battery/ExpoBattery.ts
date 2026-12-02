import { platform, sessionValue } from 'web-sim/runtime'

/** `BatteryState` from `Battery.types`. */
const BatteryState = { UNKNOWN: 0, UNPLUGGED: 1, CHARGING: 2, FULL: 3 } as const

/** A percent every this many milliseconds, about a phone's drain when idle with the screen on. */
const DRAIN_MS = 4 * 60_000
const LOW_POWER_LEVEL = 0.2

type Battery = { startLevel: number; startedAt: number }

/**
 * The session's battery: a level picked once when the shell opens, unplugged, shared by every copy of this module.
 */
function battery(): Battery {
  return sessionValue('expo-battery', () => ({
    startLevel: Math.round((0.55 + Math.random() * 0.35) * 100) / 100,
    startedAt: Date.now(),
  }))
}

function level(): number {
  const { startLevel, startedAt } = battery()
  const drained = Math.floor((Date.now() - startedAt) / DRAIN_MS) / 100
  return Math.max(LOW_POWER_LEVEL, Math.round((startLevel - drained) * 100) / 100)
}

type Listener = (event: Record<string, unknown>) => void

/**
 * `ExpoBattery`. Listeners for the level hear each percent it drains; the state and low power mode do not change.
 */
const ExpoBattery = {
  isSupported: true,
  async getBatteryLevelAsync() {
    return level()
  },
  async getBatteryStateAsync() {
    return BatteryState.UNPLUGGED
  },
  async isLowPowerModeEnabledAsync() {
    return false
  },
  ...(platform() === 'android'
    ? {
        async isBatteryOptimizationEnabledAsync() {
          return true
        },
      }
    : {}),
  addListener(eventName: string, listener: Listener) {
    if (eventName !== 'Expo.batteryLevelDidChange') {
      return { remove() {} }
    }
    let last = level()
    const timer = setInterval(() => {
      const current = level()
      if (current !== last) {
        last = current
        listener({ batteryLevel: current })
      }
    }, 10_000)
    return { remove: () => clearInterval(timer) }
  },
  removeAllListeners() {},
  startObserving() {},
  stopObserving() {},
}

export default ExpoBattery
