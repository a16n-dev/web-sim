import { getState, type SimState } from 'web-sim/runtime'

/** Liquid glass came with iOS 26. Android has none, and the module draws a plain view there. */
export function liquidGlass(state: SimState = getState()): boolean {
  return state.device.platform === 'ios' && Number.parseFloat(state.device.osVersion) >= 26
}

export function isLiquidGlassAvailable(): boolean {
  return liquidGlass()
}

export function isGlassEffectAPIAvailable(): boolean {
  return liquidGlass()
}
