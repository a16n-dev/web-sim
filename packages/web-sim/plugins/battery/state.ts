/** The battery the panel sets and `expo-battery` reports. Shared by the shell module and the override. */
export type BatteryState = {
  /** 0 to 1. */
  level: number
  power: 'unplugged' | 'charging' | 'full'
  lowPowerMode: boolean
  /** Android's battery optimisation for the app. */
  optimized: boolean
}

export const INITIAL_BATTERY: BatteryState = { level: 0.8, power: 'unplugged', lowPowerMode: false, optimized: true }
