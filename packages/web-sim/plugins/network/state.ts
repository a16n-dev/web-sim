/** The phone's connection, set in the panel. `expo-network` reports it, and the app's requests obey it. */
export type NetworkState = {
  connection: 'wifi' | 'cellular' | 'none'
  /** Connected, but the internet is out of reach: a captive portal, a dead router. */
  internetReachable: boolean
  airplaneMode: boolean
  /** Added to every request the app makes, in milliseconds. */
  latency: number
  ipAddress: string
  /**
   * Whether the event log keeps request and response bodies (text only, the first 64 KB). Off by default: the log is
   * kept on disk, and a body can hold anything.
   */
  captureBodies: boolean
}

export const INITIAL_NETWORK: NetworkState = {
  connection: 'wifi',
  internetReachable: true,
  airplaneMode: false,
  latency: 0,
  ipAddress: '192.168.1.42',
  captureBodies: false,
}

/** Whether a request can get out: a connection, not airplane mode, and the internet reachable. */
export function online(state: NetworkState): boolean {
  return state.connection !== 'none' && !state.airplaneMode && state.internetReachable
}
