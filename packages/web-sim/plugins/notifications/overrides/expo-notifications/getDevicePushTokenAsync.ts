import { DeviceEventEmitter } from 'react-native'
import { app, platform, plugin } from 'web-sim/runtime'
import { INITIAL_NOTIFICATIONS, type NotificationsState } from '../../state.ts'
import { devicePushToken as tokenFor } from '../../tokens.ts'

/** The device token in the platform's form, the one the notifications panel shows. */
export function devicePushToken(): string {
  return tokenFor(app().slug, platform(), plugin<NotificationsState>('notifications', INITIAL_NOTIFICATIONS).get().tokenGeneration)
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
