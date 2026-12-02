import { type LogEntry, noRecordChanges, type Platform, type RecordChanges, simRecords, type SimRecords } from 'web-sim/runtime'

/**
 * The address book: a few made-up people, plus the changes the app and the panel make, kept per platform in the
 * plugin's state (iOS and Android give their contacts different ids).
 */

export type Item = { id: string; label?: string; [key: string]: unknown }
export type ContactDate = { year?: number; month: number; day: number }

export type ContactRecord = {
  id: string
  isFavourite: boolean
  givenName: string | null
  middleName: string | null
  familyName: string | null
  maidenName: string | null
  nickname: string | null
  prefix: string | null
  suffix: string | null
  phoneticGivenName: string | null
  phoneticMiddleName: string | null
  phoneticFamilyName: string | null
  company: string | null
  department: string | null
  jobTitle: string | null
  phoneticCompanyName: string | null
  note: string | null
  image: string | null
  birthday: ContactDate | null
  nonGregorianBirthday: unknown
  emails: Item[]
  phones: Item[]
  dates: Item[]
  extraNames: Item[]
  addresses: Item[]
  relations: Item[]
  urlAddresses: Item[]
  socialProfiles: Item[]
  imAddresses: Item[]
}

export function empty(id: string): ContactRecord {
  return {
    id, isFavourite: false, givenName: null, middleName: null, familyName: null, maidenName: null, nickname: null,
    prefix: null, suffix: null, phoneticGivenName: null, phoneticMiddleName: null, phoneticFamilyName: null,
    company: null, department: null, jobTitle: null, phoneticCompanyName: null, note: null, image: null,
    birthday: null, nonGregorianBirthday: null, emails: [], phones: [], dates: [], extraNames: [], addresses: [],
    relations: [], urlAddresses: [], socialProfiles: [], imAddresses: [],
  }
}

type Seed = [given: string, family: string, phone: string, email: string | null, extra?: Partial<ContactRecord>]

const PEOPLE: Seed[] = [
  ['Ava', 'Chen', '(415) 555-0132', 'ava.chen@example.com', { isFavourite: true, birthday: { year: 1991, month: 4, day: 12 } }],
  ['Mateo', 'Alvarez', '(408) 555-0187', 'mateo@example.com', { company: 'Alvarez Bakery', jobTitle: 'Owner' }],
  ['Priya', 'Natarajan', '(650) 555-0144', 'priya.n@example.org', { isFavourite: true }],
  ['Jonas', 'Becker', '+49 30 5550 1234', null, { nickname: 'Joe' }],
  ['Sofia', 'Rossi', '(212) 555-0199', 'sofia.rossi@example.com', { birthday: { month: 11, day: 3 } }],
  ['Kenji', 'Watanabe', '(510) 555-0176', 'kenji@example.net', { company: 'Northwind Foods', department: 'Purchasing', jobTitle: 'Buyer' }],
  ['Amara', 'Okafor', '(628) 555-0121', 'amara.okafor@example.com', {}],
  ['Liam', 'Murphy', '(925) 555-0163', null, { note: 'Brings dessert' }],
]

function builtIn(os: Platform): ContactRecord[] {
  const ios = os === 'ios'
  return PEOPLE.map(([givenName, familyName, phone, email, extra], index) => {
    const id = ios ? `C0FFEE${String(index + 1).padStart(2, '0')}-5A1B-4C3D-9E8F-ADDRE55B00C${index}:ABPerson` : String(index + 1)
    return {
      ...empty(id),
      givenName,
      familyName,
      ...extra,
      phones: [{ id: `${id}-phone`, label: 'mobile', number: phone }],
      emails: email === null ? [] : [{ id: `${id}-email`, label: index % 3 === 1 ? 'work' : 'home', address: email }],
    }
  })
}

export function fullName(record: ContactRecord): string {
  const name = [record.prefix, record.givenName, record.middleName, record.familyName, record.suffix].filter(Boolean).join(' ')
  return name || record.company || ''
}

export type ContactsState = {
  ios: RecordChanges<ContactRecord>
  android: RecordChanges<ContactRecord>
  /** What the app added, changed and deleted. */
  log: LogEntry[]
}

export const INITIAL_CONTACTS: ContactsState = { ios: noRecordChanges(), android: noRecordChanges(), log: [] }

export type ContactsHandle = { get(): ContactsState; set(patch: Partial<ContactsState>): void }

/** The address book for a platform. `onWrite` hears each change, with a line for a log. */
export function contactBook(handle: ContactsHandle, os: Platform, onWrite?: (text: string) => void): SimRecords<ContactRecord> {
  const records = simRecords(() => builtIn(os), {
    read: () => handle.get()[os],
    write: (changes) => handle.set({ [os]: changes }),
  })
  if (onWrite === undefined) {
    return records
  }
  return {
    ...records,
    put(record) {
      const existed = records.get(record.id) !== null
      records.put(record)
      onWrite(`${existed ? 'Changed' : 'Added'} ${fullName(record) || 'a contact'}`)
      return record
    },
    remove(id) {
      const record = records.get(id)
      records.remove(id)
      onWrite(`Deleted ${record === null ? 'a contact' : fullName(record) || 'a contact'}`)
    },
  }
}

/** A contact's first phone number and email, as the panel edits them. */
export function primary(record: ContactRecord): { phone: string; email: string } {
  return { phone: String(record.phones[0]?.number ?? ''), email: String(record.emails[0]?.address ?? '') }
}
