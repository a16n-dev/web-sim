import { CodedError } from 'expo'
import { getPermission, platform, requestPermission, showDialog, simRecords } from 'web-sim/runtime'

/**
 * `expo-calendar`'s native module over a few made-up calendars, with events placed around today and the app's
 * changes kept in localStorage. Reading needs the calendar permission (reminders, on iOS, their own), as on the
 * device.
 */

export type CalendarRecord = {
  id: string
  title: string
  color: string
  entityType: 'event' | 'reminder'
  source: { id: string; name: string; type: string; isLocalAccount: boolean }
  sourceId: string
  type?: string
  allowsModifications: boolean
  allowedAvailabilities: string[]
  isPrimary?: boolean
  name?: string | null
  ownerAccount?: string
  timeZone?: string
  allowedReminders?: string[]
  allowedAttendeeTypes?: string[]
  isVisible?: boolean
  isSynced?: boolean
  accessLevel?: string
}

export type EventRecord = {
  id: string
  calendarId: string
  title: string
  location: string | null
  notes: string
  startDate: string
  endDate: string
  allDay: boolean
  timeZone: string
  url?: string
  alarms: { relativeOffset?: number; absoluteDate?: string }[]
  recurrenceRule: unknown
  availability: string
  status: string
  creationDate: string
  lastModifiedDate: string
  attendees: { name: string; email: string; role: string; status: string; type: string; isCurrentUser?: boolean }[]
}

export type ReminderRecord = {
  id: string
  calendarId: string
  title: string
  location?: string
  notes?: string
  startDate?: string
  dueDate?: string
  allDay?: boolean
  completed: boolean
  completionDate?: string
  creationDate: string
  lastModifiedDate: string
  timeZone?: string
  alarms?: unknown[]
  recurrenceRule?: unknown
}

const TIME_ZONE = 'America/Los_Angeles'

function ids() {
  const ios = platform() === 'ios'
  return {
    home: ios ? 'CA1E0001-0000-4000-8000-00000000HOME' : '1',
    work: ios ? 'CA1E0002-0000-4000-8000-00000000WORK' : '3',
    family: ios ? 'CA1E0003-0000-4000-8000-0000000FAMLY' : '4',
    holidays: '2',
    reminders: 'CA1E0004-0000-4000-8000-00000REMNDRS',
  }
}

function builtInCalendars(): CalendarRecord[] {
  const id = ids()
  if (platform() === 'ios') {
    const source = { id: '5A1B0000-0000-4000-8000-0000000C10D0', name: 'iCloud', type: 'caldav', isLocalAccount: false }
    const calendar = (calendarId: string, title: string, color: string, entityType: 'event' | 'reminder' = 'event'): CalendarRecord => ({
      id: calendarId,
      title,
      color,
      entityType,
      source,
      sourceId: source.id,
      type: 'caldav',
      allowsModifications: true,
      allowedAvailabilities: entityType === 'event' ? ['busy', 'free'] : [],
    })
    return [calendar(id.home, 'Home', '#34AADC'), calendar(id.work, 'Work', '#CC73E1'), calendar(id.family, 'Family', '#63DA38'), calendar(id.reminders, 'Reminders', '#FF9500', 'reminder')]
  }
  const account = 'you@example.com'
  const calendar = (calendarId: string, title: string, color: string, extra: Partial<CalendarRecord> = {}): CalendarRecord => ({
    id: calendarId,
    title,
    name: title,
    color,
    entityType: 'event',
    source: { id: account, name: account, type: 'com.google', isLocalAccount: false },
    sourceId: account,
    ownerAccount: account,
    timeZone: TIME_ZONE,
    allowsModifications: true,
    allowedAvailabilities: ['busy', 'free', 'tentative'],
    allowedReminders: ['alert', 'email', 'default'],
    allowedAttendeeTypes: ['none', 'required', 'optional', 'resource'],
    isVisible: true,
    isSynced: true,
    isPrimary: false,
    accessLevel: 'owner',
    ...extra,
  })
  return [
    calendar(id.home, account, '#039BE5', { isPrimary: true, name: account }),
    calendar(id.holidays, 'Holidays in United States', '#0B8043', { allowsModifications: false, accessLevel: 'read', ownerAccount: 'en.usa#holiday@group.v.calendar.google.com' }),
    calendar(id.work, 'Work', '#8E24AA'),
    calendar(id.family, 'Family', '#F4511E'),
  ]
}

/** A time on a day relative to today: `at(1, 12, 30)` is tomorrow at half past twelve. */
function at(days: number, hours = 0, minutes = 0): string {
  const date = new Date()
  date.setHours(hours, minutes, 0, 0)
  date.setDate(date.getDate() + days)
  return date.toISOString()
}

function builtInEvents(): EventRecord[] {
  const id = ids()
  const ios = platform() === 'ios'
  const created = at(-14, 10)
  const event = (n: number, calendarId: string, title: string, start: string, end: string, extra: Partial<EventRecord> = {}): EventRecord => ({
    id: ios ? `E7E00${String(n).padStart(3, '0')}-0000-4000-8000-0000000EVENT` : String(100 + n),
    calendarId,
    title,
    location: null,
    notes: '',
    startDate: start,
    endDate: end,
    allDay: false,
    timeZone: TIME_ZONE,
    alarms: [{ relativeOffset: -15 }],
    recurrenceRule: null,
    availability: 'busy',
    status: ios ? 'confirmed' : 'confirmed',
    creationDate: created,
    lastModifiedDate: created,
    attendees: [],
    ...extra,
  })
  const today = new Date().getDay()
  const toSaturday = (6 - today + 7) % 7
  const standups = [-2, -1, 0, 1, 2, 3, 4]
    .filter((offset) => {
      const day = (today + offset + 7) % 7
      return day !== 0 && day !== 6
    })
    .map((offset, index) => event(index + 1, id.work, 'Team standup', at(offset, 9, 30), at(offset, 9, 45), { alarms: [] }))
  return [
    ...standups,
    event(20, id.home, 'Lunch with Ava', at(1, 12, 30), at(1, 13, 30), {
      location: 'Tartine Manufactory, 595 Alabama St, San Francisco',
      attendees: [
        { name: 'Ava Chen', email: 'ava.chen@example.com', role: 'required', status: 'accepted', type: 'person' },
        { name: 'You', email: 'you@example.com', role: 'required', status: 'accepted', type: 'person', isCurrentUser: true },
      ],
    }),
    event(21, id.home, 'Dentist', at(3, 15), at(3, 16), { location: 'Cupertino Dental' }),
    event(22, id.family, 'Farmers market', at(toSaturday, 9), at(toSaturday, 11), { location: 'Mountain View Farmers Market' }),
    event(23, id.family, 'Dinner party', at(toSaturday, 19), at(toSaturday, 22), { notes: 'Bring the lemon tart.' }),
    event(24, id.home, 'Meal prep', at(toSaturday + 1), at(toSaturday + 2), { allDay: true, availability: 'free', alarms: [] }),
    event(25, id.work, 'Menu planning', at(-1, 14), at(-1, 15)),
  ]
}

function builtInReminders(): ReminderRecord[] {
  if (platform() !== 'ios') {
    return []
  }
  const calendarId = ids().reminders
  const created = at(-3, 18)
  const reminder = (n: number, title: string, extra: Partial<ReminderRecord>): ReminderRecord => ({
    id: `9E31D000-0000-4000-8000-00000000000${n}`,
    calendarId,
    title,
    completed: false,
    creationDate: created,
    lastModifiedDate: created,
    timeZone: TIME_ZONE,
    ...extra,
  })
  return [
    reminder(1, 'Buy oat milk', { dueDate: at(0, 18) }),
    reminder(2, 'Pick up basil', { dueDate: at(1, 17), notes: 'The big bunch' }),
    reminder(3, 'Book a table for Friday', { completed: true, completionDate: at(-1, 20) }),
  ]
}

export function calendarStore() {
  const os = platform()
  return {
    calendars: simRecords<CalendarRecord>(`expo-calendar:${os}:calendars`, builtInCalendars),
    events: simRecords<EventRecord>(`expo-calendar:${os}:events`, builtInEvents),
    reminders: simRecords<ReminderRecord>(`expo-calendar:${os}:reminders`, builtInReminders),
  }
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
  const now = new Date().toISOString()
  const start = details.startDate ?? now
  return calendarStore().events.put({
    title: '',
    location: null,
    notes: '',
    allDay: false,
    timeZone: TIME_ZONE,
    alarms: [],
    recurrenceRule: null,
    availability: 'busy',
    status: 'confirmed',
    attendees: [],
    ...details,
    startDate: start,
    endDate: details.endDate ?? new Date(new Date(start).getTime() + 3_600_000).toISOString(),
    id: newEventId(),
    calendarId,
    creationDate: now,
    lastModifiedDate: now,
  })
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
    return new ExpoCalendar(ids().home)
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
