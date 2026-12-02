import { NativeModule, registerWebModule } from 'expo'
import { platform, plugin } from 'web-sim/runtime'
import { INITIAL_NETWORK, type NetworkState, online } from '../../state.ts'

const EVENT = 'onNetworkStateChanged'

const TYPES = { wifi: 'WIFI', cellular: 'CELLULAR', none: 'NONE' } as const

const network = () => plugin<NetworkState>('network', INITIAL_NETWORK)

function report(state: NetworkState) {
  const connected = state.connection !== 'none' && !state.airplaneMode
  return { type: connected ? TYPES[state.connection] : 'NONE', isConnected: connected, isInternetReachable: online(state) }
}

/** `ExpoNetwork`, reporting the network panel. */
class ExpoNetworkModule extends NativeModule<{ [EVENT]: (state: ReturnType<typeof report>) => void }> {
  private stop: (() => void) | null = null

  async getNetworkStateAsync() {
    return report(network().get())
  }

  async getIpAddressAsync() {
    const state = network().get()
    return state.connection === 'none' || state.airplaneMode ? '0.0.0.0' : state.ipAddress
  }

  startObserving() {
    this.stop ??= network().watch((next, previous) => {
      const [a, b] = [report(next), report(previous)]
      if (a.type !== b.type || a.isConnected !== b.isConnected || a.isInternetReachable !== b.isInternetReachable) {
        this.emit(EVENT, a)
      }
    })
  }

  stopObserving() {
    this.stop?.()
    this.stop = null
  }
}

/** Android only, as on the devices: the JS layer throws `UnavailabilityError` on iOS. */
class ExpoNetworkAndroidModule extends ExpoNetworkModule {
  async isAirplaneModeEnabledAsync() {
    return network().get().airplaneMode
  }
}

export default registerWebModule(platform() === 'android' ? ExpoNetworkAndroidModule : ExpoNetworkModule, 'ExpoNetwork')
