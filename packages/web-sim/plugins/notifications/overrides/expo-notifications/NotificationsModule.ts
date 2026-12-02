import { CodedError } from 'expo'
import { getHost, getPermission, getState, permissionResponse, platform, plugin, requestPermission, type PermissionResponse } from 'web-sim/runtime'
import { normalizeContent } from '../../content.ts'
import { clone, INITIAL_NOTIFICATIONS, type Json, type NotificationsState } from '../../state.ts'
import { nextDate } from '../../trigger.ts'
import { devicePushToken } from './getDevicePushTokenAsync'

/**
 * Every native module expo-notifications' JS layer calls (the emitter, the handler, the scheduler, the presenter,
 * permissions, push tokens, categories and the badge), as one object. Each module file of the package is replaced
 * with this one; the JS layer only calls the methods that module has on the device. The schedule, the notification
 * centre, the badge and the categories are the notifications plugin's state; its shell module keeps the timers and
 * delivers, and its events reach the listeners here.
 */
const ID = 'notifications'
const notifications = () => plugin<NotificationsState>(ID, INITIAL_NOTIFICATIONS)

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

const NotificationsModule = {
  // Events: the emitter's, the handler's and the push token's, from the plugin's shell module.
  addListener(event: string, listener: (payload: unknown) => void) {
    // Payloads come from the shell's window: cloned into this one, so they are this window's objects and arrays.
    const remove = notifications().on(event, (payload) => listener(clone(payload)))
    return { remove }
  },
  removeListener() {},
  removeListeners() {},
  removeAllListeners() {},
  listenerCount(event: string) {
    return getHost().plugins.listenerCount(ID, event, 'app')
  },
  emit(event: string, payload?: unknown) {
    // To this module's own listeners, as the native emitter does.
    getHost().plugins.emit(ID, event, payload, 'shell')
  },
  // NotificationsEmitterModule
  getLastNotificationResponse() {
    return clone(notifications().get().lastResponse)
  },
  clearLastNotificationResponse() {
    notifications().set({ lastResponse: null })
  },
  // NotificationsHandlerModule
  async handleNotificationAsync(id: string, behavior: Json) {
    notifications().emit('handled', { id, behavior: clone(behavior) })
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
    const request = { identifier, content: normalizeContent(clone(content), platform()), trigger: clone(trigger) }
    const scheduled = notifications().get().scheduled.filter((item) => item.request.identifier !== identifier)
    if (trigger === null || trigger.type === 'channel') {
      notifications().set({ scheduled })
      notifications().emit('present', request)
      return identifier
    }
    const next = nextDate(request.trigger!, Date.now())
    notifications().set({ scheduled: next === null ? scheduled : [...scheduled, { request, next }] })
    return identifier
  },
  async getAllScheduledNotificationsAsync() {
    return clone(notifications().get().scheduled.map((item) => item.request))
  },
  async cancelScheduledNotificationAsync(identifier: string) {
    notifications().set({ scheduled: notifications().get().scheduled.filter((item) => item.request.identifier !== identifier) })
  },
  async cancelAllScheduledNotificationsAsync() {
    notifications().set({ scheduled: [] })
  },
  async getNextTriggerDateAsync(trigger: Json | null) {
    return trigger === null ? null : nextDate(clone(trigger), Date.now())
  },
  // NotificationPresenterModule
  async getPresentedNotificationsAsync() {
    return clone(notifications().get().delivered)
  },
  async dismissNotificationAsync(identifier: string) {
    notifications().set({ delivered: notifications().get().delivered.filter((item) => item.request.identifier !== identifier) })
  },
  async dismissAllNotificationsAsync() {
    notifications().set({ delivered: [] })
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
    notifications().set({ tokenGeneration: notifications().get().tokenGeneration + 1 })
  },
  // NotificationCategoriesModule
  async getNotificationCategoriesAsync() {
    return clone(Object.values(notifications().get().categories))
  },
  async setNotificationCategoryAsync(identifier: string, actions: Json[], options?: Json) {
    const category = clone({ identifier, actions, options: options ?? {} })
    notifications().set({ categories: { ...notifications().get().categories, [identifier]: category } })
    return category
  },
  async deleteNotificationCategoryAsync(identifier: string) {
    const { [identifier]: existed, ...categories } = notifications().get().categories
    notifications().set({ categories })
    return existed !== undefined
  },
  // BadgeModule
  async getBadgeCountAsync() {
    return notifications().get().badge
  },
  async setBadgeCountAsync(count: number) {
    notifications().set({ badge: Math.max(0, Math.floor(count)) })
    return true
  },
}

export default NotificationsModule
