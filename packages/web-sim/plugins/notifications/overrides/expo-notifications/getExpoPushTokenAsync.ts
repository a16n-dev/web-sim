import { app } from 'web-sim/runtime'
import { configProjectId, expoPushToken } from '../../tokens.ts'
import { getDevicePushTokenAsync } from './getDevicePushTokenAsync'

type Options = { devicePushToken?: { type: string; data: unknown }; projectId?: string; applicationId?: string }

/**
 * An Expo push token, made on the device instead of fetched from Expo's servers: `ExponentPushToken[...]`, the same
 * for the same device token and project, as the notifications panel shows it. Push sent to it goes nowhere; send one
 * from the panel instead.
 */
export async function getExpoPushTokenAsync(options: Options = {}) {
  const device = options.devicePushToken ?? (await getDevicePushTokenAsync())
  const data = typeof device.data === 'string' ? device.data : JSON.stringify(device.data)
  return { type: 'expo' as const, data: expoPushToken(data, options.projectId ?? configProjectId(app().config)) }
}
