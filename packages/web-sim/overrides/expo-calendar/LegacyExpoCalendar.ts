import { CodedError } from 'expo'
import { getPermission, platform, requestPermission } from 'web-sim/runtime'
import {
  calendarStore,
  createCalendarRecord,
  createEventRecord,
  ensureCalendarPermission,
  ensureRemindersPermission,
  eventFields,
  eventForm,
  inRange,
  sources,
  type CalendarRecord,
  type EventRecord,
  type ReminderRecord,
  // @ts-expect-error Resolved inside the package, to the current module's replacement: the same calendars.
} from '../ExpoCalendar'

type Store = {
  calendars: { all(): CalendarRecord[]; get(id: string): CalendarRecord | null; put(record: CalendarRecord): CalendarRecord; remove(id: string): void }
  events: { all(): EventRecord[]; get(id: string): EventRecord | null; put(record: EventRecord): EventRecord; remove(id: string): void }
  reminders: { all(): ReminderRecord[]; get(id: string): ReminderRecord | null; put(record: ReminderRecord): ReminderRecord; remove(id: string): void }
}
const store = (): Store => calendarStore()

function notFound(kind: string, id: string): never {
  throw new CodedError('E_NOT_FOUND', `${kind} with id ${id} could not be found`)
}

/**
 * The legacy `expo-calendar` API (`expo-calendar/legacy`) over the same made-up calendars as the current one.
 */
export default {
  async requestCalendarPermissionsAsync() {
    return requestPermission('calendar')
  },
  async getCalendarPermissionsAsync() {
    return getPermission('calendar')
  },
  async requestRemindersPermissionsAsync() {
    return requestPermission('reminders')
  },
  async getRemindersPermissionsAsync() {
    return getPermission('reminders')
  },

  async getCalendarsAsync(entityType: string | null) {
    // Android lists every calendar; iOS lists one kind, events unless asked for reminders.
    const all = store().calendars.all()
    if (platform() === 'android' && entityType === null) {
      ensureCalendarPermission()
      return all.filter((calendar) => calendar.entityType === 'event')
    }
    const type = entityType ?? 'event'
    if (type === 'reminder') {
      ensureRemindersPermission()
    } else {
      ensureCalendarPermission()
    }
    return all.filter((calendar) => calendar.entityType === type)
  },
  async getDefaultCalendarAsync() {
    ensureCalendarPermission()
    return store().calendars.all()[0]
  },
  async saveCalendarAsync(details: Partial<CalendarRecord> & { id?: string }) {
    ensureCalendarPermission()
    if (details.id) {
      const existing = store().calendars.get(details.id) ?? notFound('Calendar', details.id)
      return store().calendars.put({ ...existing, ...details, id: existing.id }).id
    }
    return createCalendarRecord(details).id
  },
  async deleteCalendarAsync(id: string) {
    ensureCalendarPermission()
    store().calendars.remove(id)
  },
  async getSourcesAsync() {
    ensureCalendarPermission()
    return sources()
  },
  async getSourceByIdAsync(id: string) {
    ensureCalendarPermission()
    return sources().find((source: { id: string }) => source.id === id) ?? notFound('Source', id)
  },

  async getEventsAsync(startDate: string, endDate: string, calendarIds: string[]) {
    ensureCalendarPermission()
    return store()
      .events.all()
      .filter((event) => calendarIds.includes(event.calendarId) && inRange(event.startDate, event.endDate, startDate, endDate))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map(eventFields)
  },
  async getEventByIdAsync(id: string) {
    ensureCalendarPermission()
    return eventFields(store().events.get(id) ?? notFound('Event', id))
  },
  async saveEventAsync(details: Partial<EventRecord> & { id?: string }) {
    ensureCalendarPermission()
    if (details.id) {
      const existing = store().events.get(details.id) ?? notFound('Event', details.id)
      return store().events.put({ ...existing, ...details, id: existing.id, lastModifiedDate: new Date().toISOString() }).id
    }
    return createEventRecord(details.calendarId!, details).id
  },
  async deleteEventAsync({ id }: { id: string }) {
    ensureCalendarPermission()
    store().events.remove(id)
  },
  async getAttendeesForEventAsync({ id }: { id: string }) {
    ensureCalendarPermission()
    return (store().events.get(id) ?? notFound('Event', id)).attendees
  },
  async saveAttendeeForEventAsync() {
    ensureCalendarPermission()
    return ''
  },
  async deleteAttendeeAsync() {
    ensureCalendarPermission()
  },

  async getRemindersAsync(startDate: string | null, endDate: string | null, calendarIds: string[], status: string | null) {
    ensureRemindersPermission()
    return store()
      .reminders.all()
      .filter((reminder) => calendarIds.length === 0 || calendarIds.includes(reminder.calendarId))
      .filter((reminder) => status === null || (status === 'completed') === reminder.completed)
      .filter((reminder) => {
        const date = reminder.dueDate ?? reminder.startDate
        return date === undefined || ((startDate === null || date >= startDate) && (endDate === null || date <= endDate))
      })
  },
  async getReminderByIdAsync(id: string) {
    ensureRemindersPermission()
    return store().reminders.get(id) ?? notFound('Reminder', id)
  },
  async saveReminderAsync(details: Partial<ReminderRecord> & { id?: string }) {
    ensureRemindersPermission()
    const now = new Date().toISOString()
    if (details.id) {
      const existing = store().reminders.get(details.id) ?? notFound('Reminder', details.id)
      return store().reminders.put({ ...existing, ...details, id: existing.id, lastModifiedDate: now }).id
    }
    const id = crypto.randomUUID().toUpperCase()
    return store().reminders.put({ completed: false, ...details, id, calendarId: details.calendarId!, creationDate: now, lastModifiedDate: now } as ReminderRecord).id
  },
  async deleteReminderAsync(id: string) {
    ensureRemindersPermission()
    store().reminders.remove(id)
  },

  async createEventInCalendarAsync(details: Partial<EventRecord> = {}) {
    return eventForm(details.calendarId, details)
  },
  async editEventInCalendarAsync({ id }: { id: string }) {
    return { action: 'canceled', id }
  },
  async openEventInCalendarAsync() {
    return { action: 'done' }
  },
  openEventInCalendar() {},
}
