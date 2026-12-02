import { AddressBookIcon, TrashIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { Button, defineShellPlugin, Field, IconButton, List, ListItem, Log, Row, TextField, type PluginContext } from 'web-sim/shell'
import { contactBook, type ContactRecord, type ContactsState, empty, fullName, INITIAL_CONTACTS, primary } from './contacts.ts'

/** What the panel and the CLI set on a contact. */
type Edit = { givenName?: string; familyName?: string; phone?: string; email?: string }

function book(context: PluginContext<ContactsState>) {
  return contactBook({ get: context.state, set: context.set }, context.sim().device.platform)
}

function apply(record: ContactRecord, edit: Edit): ContactRecord {
  const next = { ...record }
  if (edit.givenName !== undefined) {
    next.givenName = edit.givenName || null
  }
  if (edit.familyName !== undefined) {
    next.familyName = edit.familyName || null
  }
  if (edit.phone !== undefined) {
    const [first, ...rest] = record.phones
    next.phones = edit.phone === '' ? rest : [{ label: 'mobile', ...first, id: first?.id ?? `${record.id}-phone`, number: edit.phone }, ...rest]
  }
  if (edit.email !== undefined) {
    const [first, ...rest] = record.emails
    next.emails = edit.email === '' ? rest : [{ label: 'home', ...first, id: first?.id ?? `${record.id}-email`, address: edit.email }, ...rest]
  }
  return next
}

function Editor({ record, run }: { record: ContactRecord; run: (action: string, args?: unknown) => unknown }) {
  const { phone, email } = primary(record)
  const update = (edit: Edit) => run('update', { id: record.id, ...edit })
  return (
    <>
      <Row>
        <div style={{ flex: 1 }}>
          <TextField label="First name" placeholder="First" value={record.givenName ?? ''} onChange={(givenName) => update({ givenName })} />
        </div>
        <div style={{ flex: 1 }}>
          <TextField label="Last name" placeholder="Last" value={record.familyName ?? ''} onChange={(familyName) => update({ familyName })} />
        </div>
      </Row>
      <TextField label="Phone" placeholder="Phone" value={phone} onChange={(value) => update({ phone: value })} />
      <TextField label="Email" placeholder="Email" value={email} onChange={(value) => update({ email: value })} />
    </>
  )
}

export default defineShellPlugin<ContactsState>({
  id: 'contacts',
  title: 'Contacts',
  icon: AddressBookIcon,
  initialState: INITIAL_CONTACTS,
  actions: {
    /** Adds a contact; returns its id. */
    add: (context, args) => {
      const records = book(context)
      const id = context.sim().device.platform === 'ios' ? `${crypto.randomUUID().toUpperCase()}:ABPerson` : records.newId()
      records.put(apply(empty(id), (args ?? {}) as Edit))
      return { id }
    },
    update: (context, args) => {
      const { id, ...edit } = args as Edit & { id: string }
      const records = book(context)
      const record = records.get(id)
      if (record === null) {
        throw new Error(`No contact '${id}'`)
      }
      records.put(apply(record, edit))
    },
    remove: (context, args) => {
      book(context).remove((args as { id: string }).id)
    },
  },
  Panel: ({ state, set, run, sim }) => {
    const [open, setOpen] = useState<string | null>(null)
    const records = contactBook({ get: () => state, set }, sim.device.platform)
      .all()
      .sort((a, b) => fullName(a).localeCompare(fullName(b)))
    return (
      <>
        <Field label="Contacts" value={records.length}>
          <List>
            {records.map((record) => (
              <ListItem
                key={record.id}
                title={fullName(record) || 'No name'}
                detail={primary(record).phone || primary(record).email || undefined}
                selected={open === record.id}
                onPress={() => setOpen(open === record.id ? null : record.id)}
                actions={<IconButton icon={TrashIcon} title={`Delete ${fullName(record) || 'contact'}`} onClick={() => run('remove', { id: record.id })} />}
              >
                {open === record.id && <Editor record={record} run={run} />}
              </ListItem>
            ))}
          </List>
          <Row>
            <Button onClick={() => setOpen((run('add', { givenName: 'New', familyName: 'Contact' }) as { id: string }).id)}>Add contact</Button>
          </Row>
        </Field>
        <Field label="App">
          <Log entries={state.log} />
        </Field>
      </>
    )
  },
})
