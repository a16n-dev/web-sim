import { NativeModule, registerWebModule } from 'expo'
import { platform, sessionValue } from 'web-sim/runtime'

const EVENT = 'onNetworkStateChanged'

/**
 * The phone is on Wi-Fi. It goes offline with the browser, so devtools' offline switch takes it off the network.
 */
function networkState() {
  const online = navigator.onLine
  return { type: online ? 'WIFI' : 'NONE', isConnected: online, isInternetReachable: online }
}

class ExpoNetworkModule extends NativeModule<{ [EVENT]: (state: ReturnType<typeof networkState>) => void }> {
  private onChange = () => this.emit(EVENT, networkState())

  async getNetworkStateAsync() {
    return networkState()
  }

  /** The phone's address on the Wi-Fi network: a private one, the same all session. */
  async getIpAddressAsync() {
    return sessionValue('expo-network:ip', () => `192.168.1.${20 + Math.floor(Math.random() * 200)}`)
  }

  startObserving() {
    window.addEventListener('online', this.onChange)
    window.addEventListener('offline', this.onChange)
  }

  stopObserving() {
    window.removeEventListener('online', this.onChange)
    window.removeEventListener('offline', this.onChange)
  }
}

/** Android only, as on the devices: the JS layer throws `UnavailabilityError` on iOS. */
class ExpoNetworkAndroidModule extends ExpoNetworkModule {
  async isAirplaneModeEnabledAsync() {
    return false
  }
}

export default registerWebModule(platform() === 'android' ? ExpoNetworkAndroidModule : ExpoNetworkModule, 'ExpoNetwork')
