import { platform } from 'web-sim/runtime'
import { getDevicePushTokenAsync } from './getDevicePushTokenAsync'

type Options = { devicePushToken?: { type: string; data: unknown }; projectId?: string; applicationId?: string }

/**
 * An Expo push token, made up on the device instead of fetched from Expo's servers: `ExponentPushToken[...]`, the
 * same for the same device token and project, so it stays put across reloads. Push sent to it goes nowhere.
 */
export async function getExpoPushTokenAsync(options: Options = {}) {
  const device = options.devicePushToken ?? (await getDevicePushTokenAsync())
  const seed = `${platform()}:${options.projectId ?? ''}:${typeof device.data === 'string' ? device.data : JSON.stringify(device.data)}`
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed)))
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const id = Array.from(digest.slice(0, 22), (byte) => alphabet[byte % alphabet.length]).join('')
  return { type: 'expo' as const, data: `ExponentPushToken[${id}]` }
}
