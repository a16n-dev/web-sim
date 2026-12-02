/**
 * The phone's side of expo-notifications, kept by the notifications plugin: what the app scheduled (with when each
 * next fires), what sits in the notification centre, the badge, and the app's channels and categories. The shell
 * module keeps the timers; the override reads and changes this state. Requests, notifications and responses have
 * expo-notifications' shapes.
 */
export type Json = Record<string, unknown>
export type NotificationRequest = { identifier: string; content: Json; trigger: Json | null }
export type Scheduled = { request: NotificationRequest; next: number }
export type Delivered = { date: number; request: NotificationRequest }

export type NotificationsState = {
  scheduled: Scheduled[]
  delivered: Delivered[]
  badge: number
  /** The response to the banner tapped in this run of the app. */
  lastResponse: Json | null
  categories: Record<string, Json>
  /** Android's notification channels and their groups. */
  channels: Record<string, Json>
  channelGroups: Record<string, Json>
  /** Bumped when the app unregisters, so the device token it gets next is a new one. */
  tokenGeneration: number
  /** How many remote pushes were sent, which numbers their identifiers. */
  pushCount: number
}

export const INITIAL_NOTIFICATIONS: NotificationsState = {
  scheduled: [],
  delivered: [],
  badge: 0,
  lastResponse: null,
  categories: {},
  channels: {},
  channelGroups: {},
  tokenGeneration: 0,
  pushCount: 0,
}

/** A remote push, as the panel and `web-sim run notifications push` send it. */
export type Push = {
  title?: string
  subtitle?: string
  body?: string
  data?: Json
  badge?: number
  /** Android. */
  channelId?: string
  sound?: string | null
}

export const DEFAULT_ACTION = 'expo.modules.notifications.actions.DEFAULT'

export function clone<T>(value: T): T {
  return value === undefined || value === null ? value : (JSON.parse(JSON.stringify(value)) as T)
}
