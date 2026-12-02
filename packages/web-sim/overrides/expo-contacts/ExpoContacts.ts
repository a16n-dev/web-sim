import { getPermission, platform, requestPermission, showDialog } from 'web-sim/runtime'
// @ts-expect-error Resolved inside the package, to the current module's replacement: the same address book.
import { contactRecords, ensurePermission, fullName } from '../ExpoContactsNext'
import type { ContactRecord } from './ExpoContactsNext.ts'

type Records = { all(): ContactRecord[]; get(id: string): ContactRecord | null; put(record: ContactRecord): void; remove(id: string): void; newId(): string }
const records = (): Records => contactRecords()

type LegacyContact = {
  id?: string
  firstName?: string
  middleName?: string
  lastName?: string
  nickname?: string
  company?: string
  jobTitle?: string
  department?: string
  note?: string
  phoneNumbers?: { id?: string; label: string; number?: string }[]
  emails?: { id?: string; label: string; email?: string }[]
  birthday?: { day: number; month: number; year?: number }
}

/** A contact in the legacy shape: `firstName`, `phoneNumbers`, and a birthday whose month counts from 0. */
function legacy(record: ContactRecord, fields?: string[]) {
  const contact: Record<string, unknown> = {
    id: record.id,
    contactType: record.company && !record.givenName ? 'company' : 'person',
    name: fullName(record),
    firstName: record.givenName ?? undefined,
    middleName: record.middleName ?? undefined,
    lastName: record.familyName ?? undefined,
    nickname: record.nickname ?? undefined,
    company: record.company ?? undefined,
    jobTitle: record.jobTitle ?? undefined,
    department: record.department ?? undefined,
    note: record.note ?? undefined,
    imageAvailable: record.image !== null,
    phoneNumbers: record.phones.map((phone, index) => ({
      id: phone.id,
      label: phone.label ?? 'mobile',
      number: phone.number,
      digits: String(phone.number ?? '').replace(/[^\d+]/g, ''),
      countryCode: String(phone.number ?? '').startsWith('+49') ? 'de' : 'us',
      isPrimary: index === 0,
    })),
    emails: record.emails.map((email, index) => ({ id: email.id, label: email.label ?? 'home', email: email.address, isPrimary: index === 0 })),
    ...(record.birthday && { birthday: { ...record.birthday, month: record.birthday.month - 1 } }),
  }
  if (fields === undefined || fields.length === 0) {
    return contact
  }
  const always = ['id', 'contactType', 'name', 'firstName', 'middleName', 'lastName', 'imageAvailable']
  return Object.fromEntries(Object.entries(contact).filter(([key]) => always.includes(key) || fields.includes(key)))
}

function fromLegacy(contact: LegacyContact, id: string, existing?: ContactRecord): ContactRecord {
  const base = existing ?? contactRecords().get(id) ?? ({} as ContactRecord)
  return {
    ...base,
    id,
    isFavourite: base.isFavourite ?? false,
    givenName: contact.firstName ?? base.givenName ?? null,
    middleName: contact.middleName ?? base.middleName ?? null,
    familyName: contact.lastName ?? base.familyName ?? null,
    nickname: contact.nickname ?? base.nickname ?? null,
    company: contact.company ?? base.company ?? null,
    jobTitle: contact.jobTitle ?? base.jobTitle ?? null,
    department: contact.department ?? base.department ?? null,
    note: contact.note ?? base.note ?? null,
    birthday: contact.birthday ? { ...contact.birthday, month: contact.birthday.month + 1 } : (base.birthday ?? null),
    phones: contact.phoneNumbers?.map((phone) => ({ id: phone.id ?? crypto.randomUUID(), label: phone.label, number: phone.number })) ?? base.phones ?? [],
    emails: contact.emails?.map((email) => ({ id: email.id ?? crypto.randomUUID(), label: email.label, address: email.email })) ?? base.emails ?? [],
  } as ContactRecord
}

/**
 * The legacy `expo-contacts` API (`expo-contacts/legacy`) over the same made-up address book as the current one.
 */
export default {
  async getPermissionsAsync() {
    return getPermission('contacts')
  },
  async requestPermissionsAsync() {
    return requestPermission('contacts')
  },
  async hasContactsAsync() {
    ensurePermission()
    return records().all().length > 0
  },
  async getContactsAsync(query: { pageSize?: number; pageOffset?: number; fields?: string[]; sort?: string; name?: string; id?: string | string[] } = {}) {
    ensurePermission()
    let all = records().all()
    if (query.id !== undefined) {
      const ids = Array.isArray(query.id) ? query.id : [query.id]
      all = all.filter((record) => ids.includes(record.id))
    }
    if (query.name) {
      const name = query.name.toLowerCase()
      all = all.filter((record) => fullName(record).toLowerCase().includes(name))
    }
    const key = query.sort === 'lastName' ? 'familyName' : 'givenName'
    all = [...all].sort((a, b) => (a[key] ?? '').localeCompare(b[key] ?? ''))
    const offset = query.pageOffset ?? 0
    const page = query.pageSize ? all.slice(offset, offset + query.pageSize) : all.slice(offset)
    return {
      data: page.map((record) => legacy(record, query.fields)),
      hasNextPage: offset + page.length < all.length,
      hasPreviousPage: offset > 0,
      total: all.length,
    }
  },
  async addContactAsync(contact: LegacyContact) {
    ensurePermission()
    const id = platform() === 'ios' ? `${crypto.randomUUID().toUpperCase()}:ABPerson` : records().newId()
    records().put(fromLegacy(contact, id, { id, phones: [], emails: [], dates: [], extraNames: [], addresses: [], relations: [], urlAddresses: [], socialProfiles: [], imAddresses: [] } as unknown as ContactRecord))
    return id
  },
  async updateContactAsync(contact: LegacyContact & { id: string }) {
    ensurePermission()
    records().put(fromLegacy(contact, contact.id))
    return contact.id
  },
  async removeContactAsync(id: string) {
    ensurePermission()
    records().remove(id)
  },
  async presentContactPickerAsync() {
    const list = records().all().sort((a, b) => fullName(a).localeCompare(fullName(b)))
    const { button } = await showDialog({
      kind: 'action-sheet',
      title: 'Contacts',
      buttons: [...list.map((record) => ({ text: fullName(record) })), { text: 'Cancel', style: 'cancel' }],
    })
    return button >= 0 && button < list.length ? legacy(list[button]) : null
  },
  async getDefaultContainerIdentifierAsync() {
    return platform() === 'ios' ? 'C0NTA1NER-0000-4000-8000-000000000001' : 'local'
  },
  async getContainersAsync() {
    return [{ id: 'C0NTA1NER-0000-4000-8000-000000000001', name: 'iCloud', type: 'cardDAV' }]
  },
  async getGroupsAsync() {
    return []
  },
  async presentFormAsync() {},
  async presentAccessPickerAsync() {
    return []
  },
  addListener() {
    return { remove: () => undefined }
  },
}
