import { DeviceEventEmitter } from 'react-native'
import { app, platform } from 'web-sim/runtime'

function randomToken(alphabet: string, length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')
}

function storageKey(): string {
  return `web-sim:expo-notifications:${app().slug}:device-token-${platform()}`
}

/** A device token in the platform's form, kept per app and platform as a device keeps it per install. */
export function devicePushToken(): string {
  try {
    const stored = localStorage.getItem(storageKey())
    if (stored !== null) {
      return stored
    }
  } catch {
    // Storage blocked: a new token each time.
  }
  const base64url = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
  // APNs: 32 bytes as hex. FCM: an instance id, a colon, then 'APA91b' and the registration.
  const token =
    platform() === 'ios' ? randomToken('0123456789abcdef', 64) : `${randomToken(base64url, 22)}:APA91b${randomToken(base64url, 134)}`
  try {
    localStorage.setItem(storageKey(), token)
  } catch {
    // Storage blocked.
  }
  return token
}

export function forgetDevicePushToken(): void {
  try {
    localStorage.removeItem(storageKey())
  } catch {
    // Storage blocked.
  }
}

/**
 * The device's push token, typed for the simulated platform: an APNs token on iOS, an FCM token on Android. The web
 * build would subscribe the browser to web push instead.
 */
export async function getDevicePushTokenAsync() {
  const data = devicePushToken()
  DeviceEventEmitter.emit('onDevicePushToken', { devicePushToken: data })
  return { type: platform(), data }
}
