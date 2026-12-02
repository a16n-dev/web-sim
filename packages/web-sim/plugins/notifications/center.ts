import { getHost, phoneNow, realDelayUntil } from 'web-sim/runtime'
import type { PluginContext } from 'web-sim/shell'
import { normalizeContent } from './content.ts'
import { clone, DEFAULT_ACTION, type Delivered, type Json, type NotificationRequest, type NotificationsState, type Push } from './state.ts'
import { nextDate, repeats } from './trigger.ts'

/** How long the app's notification handler has to answer, as on iOS and Android. */
const HANDLER_TIMEOUT_MS = 3000
/** setTimeout's longest delay; a later trigger re-arms when it runs out. */
const MAX_DELAY_MS = 2 ** 31 - 1

type Context = PluginContext<NotificationsState>

const CALENDAR_TRIGGERS = ['daily', 'weekly', 'monthly', 'yearly', 'calendar']

/**
 * The phone's delivery of notifications, in the shell: a timer for each scheduled request in the state (so a request
 * scheduled before an app reload still fires, and one scheduled before a shell reload is re-armed), the app's
 * notification handler, the banner, and the response when it is tapped. Events reach the override's listeners
 * through the plugin's channel.
 */
export class NotificationCenter {
  private timers = new Map<string, { next: number; timer: ReturnType<typeof setTimeout> }>()
  private pending = new Map<string, (behavior: Json | null) => void>()
  private readonly context: Context

  constructor(context: Context) {
    this.context = context
  }

  start(): () => void {
    const removals = [
      this.context.subscribe(() => this.sync()),
      // Calendar triggers keep the phone's wall-clock time when its time zone changes.
      getHost().plugins.subscribe('locale', () => this.rezone()),
      // Triggers are in the phone's time: when its clock is set, frozen or sped up, each is re-armed, and one the clock
      // jumped past fires.
      getHost().plugins.subscribe('clock', () => this.rearm()),
      this.context.on('present', (request) => void this.deliver(clone(request as NotificationRequest))),
      this.context.on('handled', (payload) => {
        const { id, behavior } = payload as { id: string; behavior: Json }
        this.pending.get(id)?.(clone(behavior))
        this.pending.delete(id)
      }),
    ]
    this.sync()
    return () => {
      removals.forEach((remove) => remove())
      this.timers.forEach(({ timer }) => clearTimeout(timer))
      this.timers.clear()
    }
  }

  /** A new app run: it was launched from the home screen, and the last run's handler will never answer. */
  appStarted(): void {
    this.pending.forEach((resolve) => resolve(null))
    this.pending.clear()
    this.context.set({ lastResponse: null })
  }

  private rezone(): void {
    const { scheduled } = this.context.state()
    const now = phoneNow()
    const moved = scheduled.map((item) => {
      if (!CALENDAR_TRIGGERS.includes(String(item.request.trigger?.type))) {
        return item
      }
      const next = nextDate(item.request.trigger!, now)
      return next === null || next === item.next ? item : { ...item, next }
    })
    if (moved.some((item, index) => item !== scheduled[index])) {
      this.context.set({ scheduled: moved })
    }
  }

  private rearm(): void {
    this.timers.forEach(({ timer }) => clearTimeout(timer))
    this.timers.clear()
    this.sync()
  }

  /** Arms a timer for each scheduled request, and drops the timers of those cancelled. */
  private sync(): void {
    const { scheduled } = this.context.state()
    for (const [id, { timer }] of this.timers) {
      if (!scheduled.some((item) => item.request.identifier === id)) {
        clearTimeout(timer)
        this.timers.delete(id)
      }
    }
    for (const { request, next } of scheduled) {
      const armed = this.timers.get(request.identifier)
      if (armed?.next === next) {
        continue
      }
      if (armed !== undefined) {
        clearTimeout(armed.timer)
      }
      // Real milliseconds until the phone's clock reaches it; none while the clock is frozen short of it.
      const delay = realDelayUntil(next)
      if (delay === null) {
        this.timers.delete(request.identifier)
        continue
      }
      this.timers.set(request.identifier, { next, timer: setTimeout(() => this.due(request.identifier), Math.min(delay, MAX_DELAY_MS)) })
    }
  }

  private due(identifier: string): void {
    const item = this.context.state().scheduled.find((candidate) => candidate.request.identifier === identifier)
    this.timers.delete(identifier)
    if (item === undefined) {
      return
    }
    if (item.next > phoneNow()) {
      // A trigger further off than setTimeout reaches, or a clock slowed since it was armed.
      this.sync()
      return
    }
    this.fire(identifier)
  }

  /** Delivers a scheduled request now, and moves it on to its next time, or off the schedule. */
  fire(identifier: string): void {
    const { scheduled } = this.context.state()
    const item = scheduled.find((candidate) => candidate.request.identifier === identifier)
    if (item === undefined) {
      return
    }
    const next = repeats(item.request.trigger!) ? nextDate(item.request.trigger!, Math.max(item.next, phoneNow())) : null
    this.context.set({
      scheduled:
        next === null
          ? scheduled.filter((candidate) => candidate !== item)
          : scheduled.map((candidate) => (candidate === item ? { ...candidate, next } : candidate)),
    })
    void this.deliver(item.request)
  }

  /** A remote notification, arriving as APNs or FCM delivers one. */
  push(push: Push): NotificationRequest {
    const platform = this.context.sim().device.platform
    const count = this.context.state().pushCount + 1
    const content = normalizeContent(
      { title: push.title, subtitle: push.subtitle, body: push.body, data: push.data ?? {}, badge: push.badge, sound: push.sound === undefined ? 'default' : push.sound },
      platform,
    )
    const data = Object.fromEntries(Object.entries(push.data ?? {}).map(([key, value]) => [key, typeof value === 'string' ? value : JSON.stringify(value)]))
    const trigger: Json =
      platform === 'ios'
        ? {
            type: 'push',
            payload: {
              aps: {
                alert: { title: push.title, subtitle: push.subtitle, body: push.body },
                ...(push.badge !== undefined ? { badge: push.badge } : {}),
                sound: push.sound === undefined ? 'default' : push.sound,
              },
              ...(push.data ?? {}),
            },
          }
        : {
            type: 'push',
            remoteMessage: {
              collapseKey: null,
              data,
              from: null,
              messageId: `0:${count}`,
              messageType: null,
              originalPriority: 2,
              priority: 2,
              sentTime: phoneNow(),
              to: null,
              ttl: 2419200,
              notification: {
                title: push.title ?? null,
                body: push.body ?? null,
                channelId: push.channelId ?? null,
                notificationCount: push.badge ?? null,
              },
            },
          }
    const request: NotificationRequest = { identifier: `push-${count}`, content, trigger }
    this.context.set({ pushCount: count })
    void this.deliver(request, push.badge)
    return request
  }

  /** Whether the app may post notifications. Android asks from Android 13 (API 33); before it, they are on from install. */
  private allowed(): boolean {
    const status = getHost().getPermission('notifications')
    const { platform, osVersion } = this.context.sim().device
    return status === 'granted' || (platform === 'android' && Number(osVersion) < 33 && status !== 'denied')
  }

  /**
   * As the OS delivers one: nothing without permission; otherwise the app's handler (or, with none, the default that
   * shows everything) decides on the banner and the notification centre, and the app hears of it. A remote push sets
   * the badge itself.
   */
  private async deliver(request: NotificationRequest, remoteBadge?: number): Promise<void> {
    if (!this.allowed()) {
      return
    }
    const notification: Delivered = { date: phoneNow(), request }
    const behavior = await this.behaviorFor(notification)
    const listed = behavior !== null && (behavior.shouldShowList === true || behavior.shouldShowAlert === true)
    const banner = behavior !== null && (behavior.shouldShowBanner === true || behavior.shouldShowAlert === true)
    const { delivered } = this.context.state()
    const others = delivered.filter((item) => item.request.identifier !== request.identifier)
    const badge = remoteBadge ?? (behavior?.shouldSetBadge === true && typeof request.content.badge === 'number' ? request.content.badge : undefined)
    this.context.set({ delivered: listed ? [...others, notification] : others, ...(badge !== undefined ? { badge: Math.max(0, badge) } : {}) })
    this.context.emit('onDidReceiveNotification', notification)
    if (!banner) {
      return
    }
    const { content } = request
    const tapped = await getHost().notify({
      id: request.identifier,
      title: text(content.title),
      subtitle: this.context.sim().device.platform === 'ios' ? text(content.subtitle) : undefined,
      body: text(content.body),
      data: content.data,
    })
    if (tapped) {
      const lastResponse = { notification, actionIdentifier: DEFAULT_ACTION }
      this.context.set({ lastResponse, delivered: this.context.state().delivered.filter((item) => item.request.identifier !== request.identifier) })
      this.context.emit('onDidReceiveNotificationResponse', lastResponse)
    }
  }

  private behaviorFor(notification: Delivered): Promise<Json | null> {
    if (this.context.listenerCount('onHandleNotification') === 0) {
      return Promise.resolve({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true })
    }
    const id = `${notification.request.identifier}:${notification.date}`
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          this.context.emit('onHandleNotificationTimeout', { id, notification })
          resolve(null)
        }
      }, HANDLER_TIMEOUT_MS)
      this.pending.set(id, (behavior) => {
        clearTimeout(timer)
        resolve(behavior)
      })
      this.context.emit('onHandleNotification', { id, notification })
    })
  }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}
