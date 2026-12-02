import {
  fromWallTime,
  type LogEntry,
  noRecordChanges,
  phoneNow,
  phoneTimeZone,
  type Platform,
  type RecordChanges,
  simRecords,
  type SimRecords,
  toWallTime,
} from 'web-sim/runtime'

/**
 * The phone's calendars: a few made-up ones with events placed around today, plus the changes the app and the panel
 * make, kept per platform in the plugin's state (iOS and Android give their records different ids).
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

export const TIME_ZONE = 'America/Los_Angeles'

export function ids(os: Platform) {
  const ios = os === 'ios'
  return {
    home: ios ? 'CA1E0001-0000-4000-8000-00000000HOME' : '1',
    work: ios ? 'CA1E0002-0000-4000-8000-00000000WORK' : '3',
    family: ios ? 'CA1E0003-0000-4000-8000-0000000FAMLY' : '4',
    holidays: '2',
    reminders: 'CA1E0004-0000-4000-8000-00000REMNDRS',
  }
}

function builtInCalendars(os: Platform): CalendarRecord[] {
  const id = ids(os)
  if (os === 'ios') {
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

/** Today on the phone: its clock's date in its time zone, as a wall-clock time read with the UTC methods. */
function today(): Date {
  return new Date(toWallTime(phoneTimeZone(), phoneNow()))
}

/** A time on a day relative to the phone's today: `at(1, 12, 30)` is tomorrow at half past twelve. */
function at(days: number, hours = 0, minutes = 0): string {
  const wall = today()
  wall.setUTCHours(hours, minutes, 0, 0)
  wall.setUTCDate(wall.getUTCDate() + days)
  return new Date(fromWallTime(phoneTimeZone(), wall.getTime())).toISOString()
}

function builtInEvents(os: Platform): EventRecord[] {
  const id = ids(os)
  const ios = os === 'ios'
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
  const weekday = today().getUTCDay()
  const toSaturday = (6 - weekday + 7) % 7
  const standups = [-2, -1, 0, 1, 2, 3, 4]
    .filter((offset) => {
      const day = (weekday + offset + 7) % 7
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

function builtInReminders(os: Platform): ReminderRecord[] {
  if (os !== 'ios') {
    return []
  }
  const calendarId = ids(os).reminders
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

type Changes = { calendars: RecordChanges<CalendarRecord>; events: RecordChanges<EventRecord>; reminders: RecordChanges<ReminderRecord> }

const noChanges = (): Changes => ({ calendars: noRecordChanges(), events: noRecordChanges(), reminders: noRecordChanges() })

export type CalendarState = {
  ios: Changes
  android: Changes
  /** What the app added, changed and deleted. */
  log: LogEntry[]
}

export const INITIAL_CALENDAR: CalendarState = { ios: noChanges(), android: noChanges(), log: [] }

export type CalendarHandle = { get(): CalendarState; set(patch: Partial<CalendarState>): void }

export type CalendarStore = {
  calendars: SimRecords<CalendarRecord>
  events: SimRecords<EventRecord>
  reminders: SimRecords<ReminderRecord>
}

const NOUNS = { calendars: 'calendar', events: 'event', reminders: 'reminder' } as const

/** The calendars, events and reminders for a platform. `onWrite` hears each change, with a line for a log. */
export function calendarStore(handle: CalendarHandle, os: Platform, onWrite?: (text: string) => void): CalendarStore {
  const records = <K extends keyof Changes, T extends { id: string; title: string }>(kind: K, builtIn: (os: Platform) => T[]): SimRecords<T> => {
    const plain = simRecords<T>(() => builtIn(os), {
      read: () => handle.get()[os][kind] as unknown as RecordChanges<T>,
      write: (changes) => handle.set({ [os]: { ...handle.get()[os], [kind]: changes } }),
    })
    if (onWrite === undefined) {
      return plain
    }
    return {
      ...plain,
      put(record) {
        const existed = plain.get(record.id) !== null
        plain.put(record)
        onWrite(`${existed ? 'Changed' : 'Added'} ${NOUNS[kind]} ${record.title || 'with no title'}`)
        return record
      },
      remove(id) {
        const record = plain.get(id)
        plain.remove(id)
        onWrite(`Deleted ${NOUNS[kind]} ${record?.title || 'with no title'}`)
      },
    }
  }
  return {
    calendars: records('calendars', builtInCalendars),
    events: records('events', builtInEvents),
    reminders: records('reminders', builtInReminders),
  }
}

/** A new event's fields, with the module's defaults. */
export function newEvent(id: string, calendarId: string, details: Partial<EventRecord>): EventRecord {
  const now = new Date(phoneNow()).toISOString()
  const start = details.startDate ?? now
  return {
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
    id,
    calendarId,
    creationDate: now,
    lastModifiedDate: now,
  }
}
