import type { Platform } from 'web-sim/runtime'

/**
 * The device's push tokens: made from the app and the platform, so the same app on the same simulated device keeps
 * its token across reloads, as a device keeps it per install. Unregistering bumps `generation` for a new one.
 */

function hash(text: string, seed: number): number {
  let h = seed
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 2654435761)
  }
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}

function characters(seed: string, alphabet: string, length: number): string {
  let out = ''
  for (let i = 0; out.length < length; i++) {
    let value = hash(seed, i + 1)
    for (let j = 0; j < 4 && out.length < length; j++) {
      out += alphabet[value % alphabet.length]
      value = Math.floor(value / alphabet.length)
    }
  }
  return out
}

const BASE64URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const ALPHANUMERIC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'

/** APNs: 32 bytes as hex. FCM: an instance id, a colon, then 'APA91b' and the registration. */
export function devicePushToken(app: string, platform: Platform, generation: number): string {
  const seed = `${app}:${platform}:${generation}`
  return platform === 'ios' ? characters(seed, '0123456789abcdef', 64) : `${characters(seed, BASE64URL, 22)}:APA91b${characters(`${seed}:fcm`, BASE64URL, 134)}`
}

/** `ExponentPushToken[...]`, the same for the same device token and project. Push sent to it goes nowhere. */
export function expoPushToken(deviceToken: string, projectId: string | undefined): string {
  return `ExponentPushToken[${characters(`${deviceToken}:${projectId ?? ''}`, ALPHANUMERIC, 22)}]`
}

/** The EAS project id in the app's config, which `getExpoPushTokenAsync` uses when it is given none. */
export function configProjectId(config: Record<string, any> | undefined): string | undefined {
  const id = config?.extra?.eas?.projectId
  return typeof id === 'string' ? id : undefined
}
