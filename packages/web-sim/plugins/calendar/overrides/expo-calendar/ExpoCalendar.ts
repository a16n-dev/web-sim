import { CodedError } from 'expo'
import { appendLog, getPermission, platform, plugin, requestPermission, showDialog } from 'web-sim/runtime'
import {
  type CalendarRecord,
  type CalendarState,
  calendarStore as calendarStoreOf,
  type EventRecord,
  INITIAL_CALENDAR,
  newEvent,
  type ReminderRecord,
  ids,
} from '../../calendar.ts'

/**
 * `expo-calendar`'s native module over the calendar panel's calendars: a few made-up ones with events placed around
 * today, and the changes the app and the panel make. Reading needs the calendar permission (reminders, on iOS, their own), as on the
 * device.
 */

export type { CalendarRecord, EventRecord, ReminderRecord }

const calendar = () => plugin<CalendarState>('calendar', INITIAL_CALENDAR)

/** The calendars, shared with the legacy module. App changes are logged for the panel. */
export function calendarStore() {
  return calendarStoreOf(calendar(), platform(), (text) => calendar().set({ log: appendLog(calendar().get().log, text) }))
}

export function ensureCalendarPermission() {
  if (!getPermission('calendar').granted) {
    throw new CodedError('E_MISSING_PERMISSIONS', 'CALENDAR permission is required to do this operation.')
  }
}

export function ensureRemindersPermission() {
  if (!getPermission('reminders').granted) {
    throw new CodedError('E_MISSING_PERMISSIONS', 'REMINDERS permission is required to do this operation.')
  }
}

export function colorString(color: unknown): string | undefined {
  if (typeof color === 'number') {
    return `#${(color & 0xffffff).toString(16).padStart(6, '0').toUpperCase()}`
  }
  return typeof color === 'string' ? color : undefined
}

export function inRange(start: string, end: string, from: string, to: string): boolean {
  return new Date(start).getTime() < new Date(to).getTime() && new Date(end).getTime() > new Date(from).getTime()
}

/** Event fields as the module reports them; Android leaves out what it does not have. */
export function eventFields(record: EventRecord) {
  const { attendees: _attendees, ...fields } = record
  return platform() === 'android' ? { ...fields, organizerEmail: 'you@example.com', guestsCanModify: false, guestsCanInviteOthers: true, guestsCanSeeGuests: true } : { ...fields, organizer: { isCurrentUser: true, name: 'You', role: 'unknown', status: 'unknown', type: 'unknown' } }
}

export function newEventId(): string {
  return platform() === 'ios' ? `${crypto.randomUUID().toUpperCase()}` : calendarStore().events.newId()
}

export function createEventRecord(calendarId: string, details: Partial<EventRecord>): EventRecord {
  return calendarStore().events.put(newEvent(newEventId(), calendarId, details))
}

/** The system's new-event sheet, drawn as an alert with the event's title and time. */
export async function eventForm(calendarId: string | undefined, details: Partial<EventRecord>): Promise<{ action: string; id: string | null }> {
  const start = details.startDate ? new Date(details.startDate) : new Date()
  const { button } = await showDialog({
    kind: 'alert',
    title: 'New Event',
    message: [details.title || 'New Event', start.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })].join('\n'),
    buttons: [{ text: 'Cancel', style: 'cancel' }, { text: 'Add' }],
  })
  if (button !== 1) {
    return { action: 'canceled', id: null }
  }
  const store = calendarStore()
  const target = calendarId ?? store.calendars.all().find((calendar) => calendar.entityType === 'event' && calendar.allowsModifications)!.id
  return { action: 'saved', id: createEventRecord(target, details).id }
}

function update<T extends { id: string; lastModifiedDate?: string }>(records: { get(id: string): T | null; put(record: T): T }, id: string, details: Record<string, unknown>, nullable: string[] = []) {
  const record = records.get(id)
  if (record === null) {
    throw new CodedError('E_NOT_FOUND', `No record with id ${id}`)
  }
  const next: Record<string, unknown> = { ...record, ...Object.fromEntries(Object.entries(details).filter(([, value]) => value !== undefined)), id, lastModifiedDate: new Date().toISOString() }
  for (const field of nullable) {
    next[field] = null
  }
  if ('color' in details) {
    next.color = colorString(details.color) ?? (record as Record<string, unknown>).color
  }
  return records.put(next as T)
}

class ExpoCalendarAttendee {
  id?: string
  eventId?: string
  name = ''
  email = ''
  role = 'unknown'
  status = 'unknown'
  type = 'unknown'
  isCurrentUser?: boolean
  async update(details: Record<string, unknown>) {
    ensureCalendarPermission()
    Object.assign(this, details)
    const event = calendarStore().events.get(this.eventId ?? '')
    if (event !== null) {
      calendarStore().events.put({ ...event, attendees: event.attendees.map((attendee) => (attendee.email === this.email ? { ...attendee, ...details } : attendee)) as EventRecord['attendees'] })
    }
  }
  async delete() {
    ensureCalendarPermission()
    const event = calendarStore().events.get(this.eventId ?? '')
    if (event !== null) {
      calendarStore().events.put({ ...event, attendees: event.attendees.filter((attendee) => attendee.email !== this.email) })
    }
  }
}

class ExpoCalendarEvent {
  id!: string
  constructor(id: string) {
    ensureCalendarPermission()
    const record = calendarStore().events.get(id)
    if (record === null) {
      throw new CodedError('E_EVENT_NOT_FOUND', `Event with id ${id} could not be found`)
    }
    Object.assign(this, eventFields(record))
  }
  async openInCalendar() {
    return { action: 'done' }
  }
  async editInCalendar() {
    return { action: 'canceled', id: this.id }
  }
  getOccurrenceSync() {
    return this
  }
  async getAttendees() {
    ensureCalendarPermission()
    return (calendarStore().events.get(this.id)?.attendees ?? []).map((attendee, index) =>
      Object.assign(new ExpoCalendarAttendee(), attendee, { id: `${this.id}-attendee-${index}`, eventId: this.id }),
    )
  }
  async createAttendee(attendee: { email: string; name?: string; role?: string; status?: string; type?: string }) {
    ensureCalendarPermission()
    const record = calendarStore().events.get(this.id)!
    const added = { name: attendee.name ?? attendee.email, email: attendee.email, role: attendee.role ?? 'attendee', status: attendee.status ?? 'invited', type: attendee.type ?? 'required' }
    calendarStore().events.put({ ...record, attendees: [...record.attendees, added] })
    return Object.assign(new ExpoCalendarAttendee(), added, { id: `${this.id}-attendee-${record.attendees.length}`, eventId: this.id })
  }
  async getExtendedProperties() {
    return []
  }
  async setExtendedProperty() {}
  async deleteExtendedProperty() {
    return false
  }
  async update(details: Record<string, unknown>, nullableFields?: string[]) {
    ensureCalendarPermission()
    Object.assign(this, eventFields(update(calendarStore().events, this.id, details, nullableFields)))
  }
  async delete() {
    ensureCalendarPermission()
    calendarStore().events.remove(this.id)
  }
  static async get(id: string) {
    return new ExpoCalendarEvent(id)
  }
}

class ExpoCalendarReminder {
  id?: string
  constructor(id?: string) {
    if (id === undefined) {
      return
    }
    ensureRemindersPermission()
    const record = calendarStore().reminders.get(id)
    if (record === null) {
      throw new CodedError('E_REMINDER_NOT_FOUND', `Reminder with id ${id} could not be found`)
    }
    Object.assign(this, record)
  }
  async update(details: Record<string, unknown>, nullableFields?: string[]) {
    ensureRemindersPermission()
    Object.assign(this, update(calendarStore().reminders, this.id!, details, nullableFields))
  }
  async delete() {
    ensureRemindersPermission()
    calendarStore().reminders.remove(this.id!)
  }
  static async get(id: string) {
    return new ExpoCalendarReminder(id)
  }
}

class ExpoCalendar {
  id!: string
  constructor(id: string) {
    const record = calendarStore().calendars.get(id)
    if (record === null) {
      throw new CodedError('E_CALENDAR_NOT_FOUND', `Calendar with id ${id} could not be found`)
    }
    if (record.entityType === 'reminder') {
      ensureRemindersPermission()
    } else {
      ensureCalendarPermission()
    }
    Object.assign(this, record)
  }
  async listEvents(startDate: string, endDate: string) {
    ensureCalendarPermission()
    return calendarStore()
      .events.all()
      .filter((event) => event.calendarId === this.id && inRange(event.startDate, event.endDate, startDate, endDate))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((event) => new ExpoCalendarEvent(event.id))
  }
  async listReminders(startDate: string | null, endDate: string | null, status: string | null) {
    ensureRemindersPermission()
    return calendarStore()
      .reminders.all()
      .filter((reminder) => reminder.calendarId === this.id)
      .filter((reminder) => status === null || (status === 'completed') === reminder.completed)
      .filter((reminder) => {
        const date = reminder.dueDate ?? reminder.startDate
        return date === undefined || ((startDate === null || date >= startDate) && (endDate === null || date <= endDate))
      })
      .map((reminder) => new ExpoCalendarReminder(reminder.id))
  }
  async createEvent(details: Partial<EventRecord>) {
    ensureCalendarPermission()
    return new ExpoCalendarEvent(createEventRecord(this.id, details).id)
  }
  async createReminder(details: Partial<ReminderRecord>) {
    ensureRemindersPermission()
    const now = new Date().toISOString()
    const id = crypto.randomUUID().toUpperCase()
    calendarStore().reminders.put({ completed: false, ...details, id, calendarId: this.id, creationDate: now, lastModifiedDate: now } as ReminderRecord)
    return new ExpoCalendarReminder(id)
  }
  async addEventWithForm(options: Partial<EventRecord> = {}) {
    return eventForm(this.id, options)
  }
  async update(details: Record<string, unknown>) {
    ensureCalendarPermission()
    Object.assign(this, update(calendarStore().calendars, this.id, details))
  }
  async delete() {
    ensureCalendarPermission()
    const store = calendarStore()
    store.events.all().filter((event) => event.calendarId === this.id).forEach((event) => store.events.remove(event.id))
    store.calendars.remove(this.id)
  }
  static async get(id: string) {
    return new ExpoCalendar(id)
  }
}

function calendarsOf(entityType?: string | null) {
  const type = entityType ?? 'event'
  if (type === 'reminder') {
    ensureRemindersPermission()
  } else {
    ensureCalendarPermission()
  }
  return calendarStore()
    .calendars.all()
    .filter((calendar) => calendar.entityType === type)
}

export function createCalendarRecord(details: Partial<CalendarRecord> & { color?: unknown }): CalendarRecord {
  const store = calendarStore()
  const primary = store.calendars.all()[0]
  const id = platform() === 'ios' ? crypto.randomUUID().toUpperCase() : store.calendars.newId()
  return store.calendars.put({
    ...primary,
    isPrimary: platform() === 'android' ? false : undefined,
    ...details,
    title: details.title ?? 'Calendar',
    name: details.name ?? details.title ?? 'Calendar',
    entityType: details.entityType ?? 'event',
    color: colorString(details.color) ?? '#FF2D55',
    id,
  } as CalendarRecord)
}

export function sources() {
  const seen = new Map<string, CalendarRecord['source']>()
  calendarStore().calendars.all().forEach((calendar) => seen.set(calendar.source.id, calendar.source))
  return [...seen.values()]
}

export default {
  ExpoCalendar,
  ExpoCalendarEvent,
  ExpoCalendarAttendee,
  ExpoCalendarReminder,
  getDefaultCalendarSync() {
    ensureCalendarPermission()
    return new ExpoCalendar(ids(platform()).home)
  },
  async getCalendars(entityType?: string) {
    return calendarsOf(entityType).map((calendar) => new ExpoCalendar(calendar.id))
  },
  async createCalendar(details: Partial<CalendarRecord>) {
    ensureCalendarPermission()
    return new ExpoCalendar(createCalendarRecord(details).id)
  },
  /** The system calendar chooser, drawn as a sheet of the calendars. */
  async presentPicker() {
    const calendars = calendarStore().calendars.all().filter((calendar) => calendar.entityType === 'event' && calendar.allowsModifications)
    const { button } = await showDialog({
      kind: 'action-sheet',
      title: 'Choose Calendar',
      buttons: [...calendars.map((calendar) => ({ text: calendar.title })), { text: 'Cancel', style: 'cancel' }],
    })
    return button >= 0 && button < calendars.length ? new ExpoCalendar(calendars[button].id) : null
  },
  async listEvents(calendarIds: string[], startDate: string, endDate: string) {
    ensureCalendarPermission()
    return calendarStore()
      .events.all()
      .filter((event) => (calendarIds.length === 0 || calendarIds.includes(event.calendarId)) && inRange(event.startDate, event.endDate, startDate, endDate))
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((event) => new ExpoCalendarEvent(event.id))
  },
  async getCalendarById(id: string) {
    return new ExpoCalendar(id)
  },
  async getEventById(id: string) {
    return new ExpoCalendarEvent(id)
  },
  async getReminderById(id: string) {
    return new ExpoCalendarReminder(id)
  },
  async requestCalendarPermissions() {
    return requestPermission('calendar')
  },
  async getCalendarPermissions() {
    return getPermission('calendar')
  },
  async requestRemindersPermissions() {
    return requestPermission('reminders')
  },
  async getRemindersPermissions() {
    return getPermission('reminders')
  },
  getSourcesSync() {
    ensureCalendarPermission()
    return sources()
  },
}
