import { app, platform, showDialog } from 'web-sim/runtime'

type Options = {
  keychainService?: string
  requireAuthentication?: boolean
  authenticationPrompt?: string
}

type Item = { value: string; requireAuthentication?: boolean }

/**
 * The keychain (iOS) or encrypted shared preferences (Android), kept in localStorage under
 * `web-sim:secure-store:<app slug>:`, then the keychain service when one is given, then the key.
 */
function storageKey(key: string, options: Options): string {
  const service = options.keychainService ? `${options.keychainService}:` : ''
  return `web-sim:secure-store:${app().slug}:${service}${key}`
}

function read(key: string, options: Options): Item | null {
  const raw = localStorage.getItem(storageKey(key, options))
  if (raw === null) {
    return null
  }
  try {
    return JSON.parse(raw) as Item
  } catch {
    return { value: raw }
  }
}

function write(value: string, key: string, options: Options): void {
  const item: Item = options.requireAuthentication ? { value, requireAuthentication: true } : { value }
  localStorage.setItem(storageKey(key, options), JSON.stringify(item))
}

/** The biometric prompt the OS shows for an item that requires authentication. Throws when it does not pass. */
async function authenticate(options: Options): Promise<void> {
  const { button } = await showDialog({ kind: 'biometric', reason: options.authenticationPrompt })
  if (button !== 0) {
    throw new Error(button === 2 ? 'User canceled the operation.' : 'Authentication failed.')
  }
}

const ExpoSecureStore = {
  // iOS's keychain accessibility constants.
  AFTER_FIRST_UNLOCK: 0,
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  ALWAYS: 2,
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 3,
  ALWAYS_THIS_DEVICE_ONLY: 4,
  WHEN_UNLOCKED: 5,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,

  async getValueWithKeyAsync(key: string, options: Options = {}): Promise<string | null> {
    const item = read(key, options)
    if (item?.requireAuthentication) {
      await authenticate(options)
    }
    return item?.value ?? null
  },

  async setValueWithKeyAsync(value: string, key: string, options: Options = {}): Promise<void> {
    // Android asks when an item that requires authentication is written; iOS only when it is read.
    if (options.requireAuthentication && platform() === 'android') {
      await authenticate(options)
    }
    write(value, key, options)
  },

  async deleteValueWithKeyAsync(key: string, options: Options = {}): Promise<void> {
    localStorage.removeItem(storageKey(key, options))
  },

  /** The synchronous calls cannot wait for a prompt, so they read and write without one. */
  getValueWithKeySync(key: string, options: Options = {}): string | null {
    return read(key, options)?.value ?? null
  },

  setValueWithKeySync(value: string, key: string, options: Options = {}): void {
    write(value, key, options)
  },

  canUseBiometricAuthentication(): boolean {
    return true
  },
}

export default ExpoSecureStore
