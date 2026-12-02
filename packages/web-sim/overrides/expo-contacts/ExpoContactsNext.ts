import { CodedError } from 'expo'
import { getPermission, platform, requestPermission, showDialog, simRecords } from 'web-sim/runtime'

/**
 * `expo-contacts`' native module over a small made-up address book, kept with the app's changes in localStorage.
 * Reading or changing it needs the contacts permission, as on the device; the system contact picker does not.
 */

type Item = { id: string; label?: string; [key: string]: unknown }
type ContactDate = { year?: number; month: number; day: number }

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

const SCALARS = [
  'givenName', 'middleName', 'familyName', 'maidenName', 'nickname', 'prefix', 'suffix', 'phoneticGivenName',
  'phoneticMiddleName', 'phoneticFamilyName', 'company', 'department', 'jobTitle', 'phoneticCompanyName', 'note',
  'image', 'birthday', 'nonGregorianBirthday',
] as const

/** Each list field, by the name its methods use: `addEmail`, `getEmails`, `updateEmail`, `deleteEmail`. */
const LISTS = {
  Email: 'emails',
  Phone: 'phones',
  Date: 'dates',
  ExtraName: 'extraNames',
  Address: 'addresses',
  Relation: 'relations',
  UrlAddress: 'urlAddresses',
  SocialProfile: 'socialProfiles',
  ImAddress: 'imAddresses',
} as const

type ListField = (typeof LISTS)[keyof typeof LISTS]

function empty(id: string): ContactRecord {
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

function builtIn(): ContactRecord[] {
  const ios = platform() === 'ios'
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

/** The address book, shared with the legacy module. */
export function contactRecords() {
  return simRecords<ContactRecord>(`expo-contacts:${platform()}`, builtIn)
}

export function fullName(record: ContactRecord): string {
  const name = [record.prefix, record.givenName, record.middleName, record.familyName, record.suffix].filter(Boolean).join(' ')
  return name || record.company || ''
}

export function ensurePermission() {
  if (!getPermission('contacts').granted) {
    throw new CodedError('ERR_MISSING_PERMISSION', 'Missing contacts permission.')
  }
}

function withIds(items: Item[] | undefined): Item[] {
  return (items ?? []).map((item) => ({ ...item, id: item.id ?? crypto.randomUUID() }))
}

function details(record: ContactRecord, fields?: readonly string[]) {
  const all = { ...record, fullName: fullName(record), thumbnail: record.image }
  if (fields === undefined) {
    return all
  }
  return Object.fromEntries([['id', record.id], ...fields.map((field) => [field, all[field as keyof typeof all] ?? null])])
}

function query(options: { limit?: number; offset?: number; sortOrder?: string; name?: string } = {}): ContactRecord[] {
  ensurePermission()
  let records = contactRecords().all()
  if (options.name) {
    const name = options.name.toLowerCase()
    records = records.filter((record) => fullName(record).toLowerCase().includes(name))
  }
  if (options.sortOrder !== 'none') {
    const key = options.sortOrder === 'familyName' ? 'familyName' : 'givenName'
    records = [...records].sort((a, b) => (a[key] ?? '').localeCompare(b[key] ?? ''))
  }
  const offset = options.offset ?? 0
  return records.slice(offset, options.limit === undefined ? undefined : offset + options.limit)
}

function changed() {
  window.dispatchEvent(new CustomEvent('web-sim:contacts-change'))
}

class Contact {
  id: string
  constructor(id: string) {
    this.id = id
  }
  protected record(): ContactRecord {
    ensurePermission()
    const record = contactRecords().get(this.id)
    if (record === null) {
      throw new CodedError('ERR_CONTACT_NOT_FOUND', `Contact ${this.id} not found`)
    }
    return record
  }
  protected save(change: Partial<ContactRecord>) {
    contactRecords().put({ ...this.record(), ...change, id: this.id })
    changed()
  }
  async delete() {
    this.record()
    contactRecords().remove(this.id)
    changed()
  }
  async patch(patch: Partial<ContactRecord>) {
    const change: Partial<ContactRecord> = { ...patch }
    for (const field of Object.values(LISTS)) {
      if (patch[field] !== undefined) {
        change[field] = withIds(patch[field])
      }
    }
    this.save(change)
  }
  async update(contact: Partial<ContactRecord>) {
    this.record()
    const next = { ...empty(this.id), ...contact, id: this.id }
    for (const field of Object.values(LISTS)) {
      next[field] = withIds(contact[field])
    }
    contactRecords().put(next)
    changed()
  }
  async getDetails(fields?: readonly string[]) {
    return details(this.record(), fields)
  }
  async editWithForm() {
    this.record()
    return false
  }
  async getFullName() {
    return fullName(this.record())
  }
  async getIsFavourite() {
    return this.record().isFavourite
  }
  async setIsFavourite(isFavourite: boolean) {
    this.save({ isFavourite })
    return true
  }
  async getThumbnail() {
    return this.record().image
  }

  static async getAll(this: new (id: string) => Contact, options?: Parameters<typeof query>[0]) {
    return query(options).map((record) => new this(record.id))
  }
  static async getAllDetails(fields: readonly string[], options?: Parameters<typeof query>[0]) {
    return query(options).map((record) => details(record, fields))
  }
  static async getCount() {
    return query().length
  }
  static async hasAny() {
    return query().length > 0
  }
  static async create(this: new (id: string) => Contact, contact: Partial<ContactRecord>) {
    ensurePermission()
    const records = contactRecords()
    const id = platform() === 'ios' ? `${crypto.randomUUID().toUpperCase()}:ABPerson` : records.newId()
    const record = { ...empty(id), ...contact, id }
    for (const field of Object.values(LISTS)) {
      record[field] = withIds(contact[field])
    }
    records.put(record)
    changed()
    return new this(id)
  }
  static async presentCreateForm() {
    return false
  }
  /** The system contact picker, which needs no permission: drawn as a sheet of the address book's names. */
  static async presentPicker(this: new (id: string) => Contact) {
    const records = contactRecords().all().sort((a, b) => fullName(a).localeCompare(fullName(b)))
    const { button } = await showDialog({
      kind: 'action-sheet',
      title: 'Contacts',
      buttons: [...records.map((record) => ({ text: fullName(record) })), { text: 'Cancel', style: 'cancel' }],
    })
    return button >= 0 && button < records.length ? new this(records[button].id) : null
  }
  static async presentAccessPicker() {
    return []
  }
}

// The scalar getters and setters, and the list methods, made from the field names.
const prototype = Contact.prototype as unknown as Record<string, unknown>
for (const field of SCALARS) {
  const name = field[0].toUpperCase() + field.slice(1)
  prototype[`get${name}`] = async function (this: Contact) {
    return (this as unknown as { record(): ContactRecord }).record()[field] ?? null
  }
  prototype[`set${name}`] = async function (this: Contact, value: unknown) {
    ;(this as unknown as { save(change: Partial<ContactRecord>): void }).save({ [field]: value ?? null })
    return true
  }
}
for (const [name, field] of Object.entries(LISTS) as [string, ListField][]) {
  const access = (contact: Contact) => contact as unknown as { record(): ContactRecord; save(change: Partial<ContactRecord>): void }
  prototype[`add${name}`] = async function (this: Contact, item: Omit<Item, 'id'>) {
    const id = crypto.randomUUID()
    access(this).save({ [field]: [...access(this).record()[field], { ...item, id }] })
    return id
  }
  prototype[`get${name}s`] = async function (this: Contact) {
    return access(this).record()[field]
  }
  prototype[`update${name}`] = async function (this: Contact, item: Item) {
    access(this).save({ [field]: access(this).record()[field].map((existing) => (existing.id === item.id ? item : existing)) })
  }
  prototype[`delete${name}`] = async function (this: Contact, item: Item | string) {
    const id = typeof item === 'string' ? item : item.id
    access(this).save({ [field]: access(this).record()[field].filter((existing) => existing.id !== id) })
  }
}

export default {
  Contact,
  async getPermissionsAsync() {
    return { ...getPermission('contacts'), accessPrivileges: getPermission('contacts').granted ? 'all' : 'none' }
  },
  async requestPermissionsAsync() {
    const response = await requestPermission('contacts')
    return { ...response, accessPrivileges: response.granted ? 'all' : 'none' }
  },
  addListener(eventName: string, listener: () => void) {
    if (eventName !== 'contactsDidChange') {
      return { remove: () => undefined }
    }
    const handler = () => listener()
    window.addEventListener('web-sim:contacts-change', handler)
    return { remove: () => window.removeEventListener('web-sim:contacts-change', handler) }
  },
  removeListener() {},
  removeAllListeners() {},
  emit() {},
  listenerCount: () => 0,
}
