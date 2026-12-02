import type { Platform, SimNotification, SimNotificationCenter } from '../../runtime/index.ts'

type Json = Record<string, unknown>
type Request = { identifier: string; content: Json; trigger: Json | null }
type Delivered = { date: number; request: Request }

type System = {
  notify: (notification: SimNotification) => Promise<boolean>
  /** Whether the app may post notifications. */
  allowed: () => boolean
  platform: () => Platform
  /** Where expo-notifications keeps the badge count. */
  badgeKey: string
}

const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT'
/** How long the app's notification handler has to answer, as on iOS and Android. */
const HANDLER_TIMEOUT_MS = 3000
/** setTimeout's longest delay; a later trigger re-arms when it runs out. */
const MAX_DELAY_MS = 2 ** 31 - 1
/** What `scheduleNotificationAsync` puts in a date component the trigger leaves out. */
const PLACEHOLDER = -9999

/**
 * The phone's side of expo-notifications: the scheduled requests and their timers, the notifications delivered to
 * the notification centre, and the last response. It lives in the shell, so a request scheduled before an app reload
 * still fires, and a banner shows while the app is reloading. The app's listeners are dropped at each new run.
 */
export class NotificationCenter implements SimNotificationCenter {
  private listeners = new Map<string, Set<(payload: unknown) => void>>()
  private timers = new Map<string, { request: Request; timer: ReturnType<typeof setTimeout> }>()
  private delivered: Delivered[] = []
  private response: Json | null = null
  private pending = new Map<string, (behavior: Json | null) => void>()

  private readonly system: System

  constructor(system: System) {
    this.system = system
  }

  /** A new app run: the last run's listeners are gone, and it was launched from the home screen. */
  startRun(): void {
    this.listeners.clear()
    this.pending.forEach((resolve) => resolve(null))
    this.pending.clear()
    this.response = null
  }

  addListener = (event: string, listener: (payload: unknown) => void): (() => void) => {
    let set = this.listeners.get(event)
    if (set === undefined) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(listener)
    return () => set.delete(listener)
  }

  listenerCount = (event: string): number => this.listeners.get(event)?.size ?? 0

  emit = (event: string, payload?: unknown): void => {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      try {
        listener(payload === undefined ? undefined : clone(payload))
      } catch (error) {
        console.error(error)
      }
    }
  }

  schedule = (input: Request): void => {
    const request = clone(input)
    this.cancel(request.identifier)
    if (request.trigger === null || request.trigger.type === 'channel') {
      setTimeout(() => void this.deliver(request), 0)
      return
    }
    this.arm(request)
  }

  cancel = (identifier?: string): void => {
    for (const [id, { timer }] of this.timers) {
      if (identifier === undefined || id === identifier) {
        clearTimeout(timer)
        this.timers.delete(id)
      }
    }
  }

  scheduled = (): unknown[] => [...this.timers.values()].map(({ request }) => clone(request))

  nextTriggerDate = (trigger: Json | null): number | null => (trigger === null ? null : nextDate(trigger, Date.now()))

  handled = (id: string, behavior: Json): void => {
    this.pending.get(id)?.(clone(behavior))
    this.pending.delete(id)
  }

  presented = (): unknown[] => this.delivered.map(clone)

  dismiss = (identifier?: string): void => {
    this.delivered = identifier === undefined ? [] : this.delivered.filter((item) => item.request.identifier !== identifier)
  }

  lastResponse = (): unknown => (this.response === null ? null : clone(this.response))

  clearLastResponse = (): void => {
    this.response = null
  }

  private arm(request: Request, after = Date.now()): void {
    const at = nextDate(request.trigger!, after)
    if (at === null) {
      return
    }
    const fire = () => {
      if (at - Date.now() > 0) {
        this.timers.set(request.identifier, { request, timer: setTimeout(fire, Math.min(at - Date.now(), MAX_DELAY_MS)) })
        return
      }
      this.timers.delete(request.identifier)
      if (repeats(request.trigger!)) {
        this.arm(request, at)
      }
      void this.deliver(request)
    }
    this.timers.set(request.identifier, { request, timer: setTimeout(fire, Math.min(Math.max(at - Date.now(), 0), MAX_DELAY_MS)) })
  }

  /**
   * As the OS delivers one: nothing without permission; otherwise the app's handler (or, with none, the default
   * that shows everything) decides on the banner and the notification centre, and the app hears of it.
   */
  private async deliver(request: Request): Promise<void> {
    if (!this.system.allowed()) {
      return
    }
    const notification: Delivered = { date: Date.now(), request }
    const behavior = await this.behaviorFor(notification)
    const listed = behavior !== null && (behavior.shouldShowList === true || behavior.shouldShowAlert === true)
    const banner = behavior !== null && (behavior.shouldShowBanner === true || behavior.shouldShowAlert === true)
    this.dismiss(request.identifier)
    if (behavior?.shouldSetBadge === true && typeof request.content.badge === 'number') {
      try {
        localStorage.setItem(this.system.badgeKey, JSON.stringify(request.content.badge))
      } catch {
        // Storage blocked.
      }
    }
    if (listed) {
      this.delivered = [...this.delivered, notification]
    }
    this.emit('onDidReceiveNotification', notification)
    if (!banner) {
      return
    }
    const { content } = request
    const tapped = await this.system.notify({
      id: request.identifier,
      title: text(content.title),
      subtitle: this.system.platform() === 'ios' ? text(content.subtitle) : undefined,
      body: text(content.body),
      data: content.data,
    })
    if (tapped) {
      this.dismiss(request.identifier)
      this.response = { notification, actionIdentifier: DEFAULT_ACTION }
      this.emit('onDidReceiveNotificationResponse', this.response)
    }
  }

  private behaviorFor(notification: Delivered): Promise<Json | null> {
    if (this.listenerCount('onHandleNotification') === 0) {
      return Promise.resolve({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: true })
    }
    const id = `${notification.request.identifier}:${notification.date}`
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          this.emit('onHandleNotificationTimeout', { id, notification })
          resolve(null)
        }
      }, HANDLER_TIMEOUT_MS)
      this.pending.set(id, (behavior) => {
        clearTimeout(timer)
        resolve(behavior)
      })
      this.emit('onHandleNotification', { id, notification })
    })
  }
}

function clone<T>(value: T): T {
  return value === undefined || value === null ? value : (JSON.parse(JSON.stringify(value)) as T)
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}

function repeats(trigger: Json): boolean {
  switch (trigger.type) {
    case 'timeInterval':
    case 'calendar':
      return trigger.repeats === true
    case 'daily':
    case 'weekly':
    case 'monthly':
    case 'yearly':
      return true
    default:
      return false
  }
}

function component(trigger: Json, key: string): number | undefined {
  const value = trigger[key]
  return typeof value === 'number' && value !== PLACEHOLDER ? value : undefined
}

/**
 * When a parsed trigger next fires after `after`, or null when it never will. Calendar-like triggers are matched
 * minute by minute over the next year and a bit, in local time.
 */
export function nextDate(trigger: Json, after: number): number | null {
  switch (trigger.type) {
    case 'timeInterval':
      return after + (trigger.seconds as number) * 1000
    case 'date': {
      const at = trigger.timestamp as number
      return at > after ? at : null
    }
    case 'daily':
      return matchMinute(after, { hour: component(trigger, 'hour'), minute: component(trigger, 'minute') })
    case 'weekly':
      return matchMinute(after, {
        weekday: component(trigger, 'weekday'),
        hour: component(trigger, 'hour'),
        minute: component(trigger, 'minute'),
      })
    case 'monthly':
      return matchMinute(after, { day: component(trigger, 'day'), hour: component(trigger, 'hour'), minute: component(trigger, 'minute') })
    case 'yearly': {
      // 0-based, as JavaScript's Date counts months.
      const month = component(trigger, 'month')
      return matchMinute(after, {
        month: month === undefined ? undefined : month + 1,
        day: component(trigger, 'day'),
        hour: component(trigger, 'hour'),
        minute: component(trigger, 'minute'),
      })
    }
    case 'calendar':
      return matchMinute(
        after,
        {
          year: component(trigger, 'year'),
          month: component(trigger, 'month'),
          day: component(trigger, 'day'),
          weekday: component(trigger, 'weekday'),
          hour: component(trigger, 'hour'),
          minute: component(trigger, 'minute'),
        },
        component(trigger, 'second') ?? 0,
      )
    default:
      return null
  }
}

/** Month 1-12, weekday 1-7 from Sunday, as iOS's date components count them. */
type Components = { year?: number; month?: number; day?: number; weekday?: number; hour?: number; minute?: number }

function matchMinute(after: number, want: Components, second = 0): number | null {
  const date = new Date(after)
  date.setSeconds(second, 0)
  if (date.getTime() <= after) {
    date.setMinutes(date.getMinutes() + 1)
  }
  for (let step = 0; step < 60 * 24 * 400; step++) {
    if (
      (want.year === undefined || date.getFullYear() === want.year) &&
      (want.month === undefined || date.getMonth() + 1 === want.month) &&
      (want.day === undefined || date.getDate() === want.day) &&
      (want.weekday === undefined || date.getDay() + 1 === want.weekday) &&
      (want.hour === undefined || date.getHours() === want.hour) &&
      (want.minute === undefined || date.getMinutes() === want.minute)
    ) {
      return date.getTime()
    }
    date.setMinutes(date.getMinutes() + 1)
  }
  return null
}
