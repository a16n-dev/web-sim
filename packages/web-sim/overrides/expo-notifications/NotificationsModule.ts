import { CodedError } from 'expo'
import { devicePushToken, forgetDevicePushToken } from './getDevicePushTokenAsync'
import { app, getHost, getPermission, getState, permissionResponse, platform, requestPermission, type PermissionResponse } from 'web-sim/runtime'

/**
 * Every native module expo-notifications' JS layer calls (the emitter, the handler, the scheduler, the presenter,
 * permissions, push tokens, categories and the badge), as one object. Each module file of the package is replaced
 * with this one; the JS layer only calls the methods that module has on the device. Delivery lives in the shell's
 * notification centre, so scheduled notifications keep their timers across app reloads.
 */
type Json = Record<string, unknown>

function center() {
  return getHost().notificationCenter
}

function clone<T>(value: T): T {
  return value === undefined || value === null ? value : (JSON.parse(JSON.stringify(value)) as T)
}

function storageKey(name: string): string {
  return `web-sim:expo-notifications:${app().slug}:${name}`
}

function read<T>(name: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(storageKey(name))
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function write(name: string, value: unknown): void {
  try {
    localStorage.setItem(storageKey(name), JSON.stringify(value))
  } catch {
    // Storage blocked: lasts until the tab closes.
  }
}

/** Android 13 (API 33) added the notifications permission; before it, notifications are allowed from install. */
function promptsForPermission(): boolean {
  return platform() === 'ios' || Number(getState().device.osVersion) >= 33
}

function withPlatformDetails(response: PermissionResponse) {
  if (platform() === 'android') {
    // AndroidImportance: DEFAULT 5, NONE 2.
    return { ...response, android: { importance: response.granted ? 5 : 2, interruptionFilter: 1 } }
  }
  const granted = response.granted
  return {
    ...response,
    ios: {
      // IosAuthorizationStatus: NOT_DETERMINED 0, DENIED 1, AUTHORIZED 2.
      status: response.status === 'undetermined' ? 0 : granted ? 2 : 1,
      allowsDisplayInNotificationCenter: granted,
      allowsDisplayOnLockScreen: granted,
      allowsDisplayInCarPlay: null,
      allowsAlert: granted,
      allowsBadge: granted,
      allowsSound: granted,
      allowsCriticalAlerts: null,
      alertStyle: granted ? 1 : 0,
      allowsPreviews: granted ? 1 : null,
      providesAppNotificationSettings: false,
      allowsAnnouncements: null,
    },
  }
}

/** The content as the native module reports it back: every field present, `sound: true` as 'default'. */
function normalizeContent(input: Json): Json {
  const sound = input.sound === true ? 'default' : typeof input.sound === 'string' ? input.sound : null
  const common = {
    title: input.title ?? null,
    subtitle: input.subtitle ?? null,
    body: input.body ?? null,
    data: input.data ?? {},
    categoryIdentifier: input.categoryIdentifier ?? null,
    sound: sound === null || ['default', 'defaultCritical', 'defaultRingtone'].includes(sound) ? sound : 'custom',
  }
  if (platform() === 'android') {
    return {
      ...common,
      badge: input.badge ?? null,
      color: input.color ?? null,
      priority: input.priority ?? 'default',
      vibrationPattern: input.vibrate ?? null,
      autoDismiss: input.autoDismiss ?? true,
      sticky: input.sticky ?? false,
      threadIdentifier: input.threadIdentifier ?? null,
    }
  }
  return {
    ...common,
    badge: input.badge ?? null,
    launchImageName: input.launchImageName ?? null,
    attachments: input.attachments ?? [],
    threadIdentifier: input.threadIdentifier ?? null,
    interruptionLevel: input.interruptionLevel ?? 'active',
    targetContentIdentifier: null,
  }
}

const NotificationsModule = {
  // Events: the emitter's, the handler's and the push token's, all through the shell.
  addListener(event: string, listener: (payload: unknown) => void) {
    // Payloads come from the shell's window: cloned into this one, so they are this window's objects and arrays.
    const remove = center()?.addListener(event, (payload) => listener(clone(payload))) ?? (() => undefined)
    return { remove }
  },
  removeListener() {},
  removeListeners() {},
  removeAllListeners() {},
  listenerCount(event: string) {
    return center()?.listenerCount(event) ?? 0
  },
  emit(event: string, payload?: unknown) {
    center()?.emit(event, payload)
  },

  // NotificationsEmitterModule
  getLastNotificationResponse() {
    return clone(center()?.lastResponse() ?? null)
  },
  clearLastNotificationResponse() {
    center()?.clearLastResponse()
  },

  // NotificationsHandlerModule
  async handleNotificationAsync(id: string, behavior: Json) {
    center()?.handled(id, behavior)
  },

  // NotificationScheduler
  async scheduleNotificationAsync(identifier: string, content: Json, trigger: Json | null) {
    if (trigger?.type === 'timeInterval') {
      const seconds = trigger.seconds as number
      if (!(seconds > 0)) {
        throw new CodedError('ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE', 'The time interval must be greater than 0.')
      }
      if (platform() === 'ios' && trigger.repeats === true && seconds < 60) {
        throw new CodedError('ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE', 'The time interval must be at least 60 if repeating.')
      }
    }
    if (trigger?.type === 'date' && (trigger.timestamp as number) <= Date.now()) {
      throw new CodedError('ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE', 'The date must be in the future.')
    }
    center()?.schedule({ identifier, content: normalizeContent(content), trigger: clone(trigger) })
    return identifier
  },
  async getAllScheduledNotificationsAsync() {
    return clone(center()?.scheduled() ?? [])
  },
  async cancelScheduledNotificationAsync(identifier: string) {
    center()?.cancel(identifier)
  },
  async cancelAllScheduledNotificationsAsync() {
    center()?.cancel()
  },
  async getNextTriggerDateAsync(trigger: Json | null) {
    return center()?.nextTriggerDate(clone(trigger)) ?? null
  },

  // NotificationPresenterModule
  async getPresentedNotificationsAsync() {
    return clone(center()?.presented() ?? [])
  },
  async dismissNotificationAsync(identifier: string) {
    center()?.dismiss(identifier)
  },
  async dismissAllNotificationsAsync() {
    center()?.dismiss()
  },

  // NotificationPermissionsModule
  async getPermissionsAsync() {
    const response = getPermission('notifications')
    if (!promptsForPermission() && response.status === 'undetermined') {
      return withPlatformDetails(permissionResponse('granted'))
    }
    return withPlatformDetails(response)
  },
  async requestPermissionsAsync() {
    if (!promptsForPermission()) {
      return NotificationsModule.getPermissionsAsync()
    }
    return withPlatformDetails(await requestPermission('notifications'))
  },
  async getExactAlarmPermissionsAsync() {
    return { status: 'granted', granted: true, canAskAgain: true, expires: 'never' }
  },
  async requestExactAlarmPermissionsAsync() {
    return { status: 'granted', granted: true, canAskAgain: true, expires: 'never' }
  },

  // PushTokenManager
  async getDevicePushTokenAsync() {
    return devicePushToken()
  },
  async unregisterForNotificationsAsync() {
    forgetDevicePushToken()
  },

  // NotificationCategoriesModule
  async getNotificationCategoriesAsync() {
    return Object.values(read<Record<string, Json>>('categories', {}))
  },
  async setNotificationCategoryAsync(identifier: string, actions: Json[], options?: Json) {
    const category = clone({ identifier, actions, options: options ?? {} })
    write('categories', { ...read<Record<string, Json>>('categories', {}), [identifier]: category })
    return category
  },
  async deleteNotificationCategoryAsync(identifier: string) {
    const categories = read<Record<string, Json>>('categories', {})
    const existed = identifier in categories
    delete categories[identifier]
    write('categories', categories)
    return existed
  },

  // BadgeModule
  async getBadgeCountAsync() {
    return read<number>('badge', 0)
  },
  async setBadgeCountAsync(count: number) {
    write('badge', Math.max(0, Math.floor(count)))
    return true
  },
}

export default NotificationsModule
