import { CalendarDays, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, defineShellPlugin, Field, IconButton, List, ListItem, Log, Row, TextField, type PluginContext } from 'web-sim/shell'
import { type CalendarState, calendarStore, type EventRecord, INITIAL_CALENDAR, newEvent } from './calendar.ts'

/** What the panel and the CLI set on an event. Times are ISO strings, or `datetime-local` values in local time. */
type Edit = { title?: string; start?: string; end?: string; calendarId?: string }

function store(context: PluginContext<CalendarState>) {
  return calendarStore({ get: context.state, set: context.set }, context.sim().device.platform)
}

/** An ISO time as a `datetime-local` value, in local time. */
function local(iso: string): string {
  const date = new Date(iso)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function apply(event: EventRecord, edit: Edit): EventRecord {
  const next = { ...event, lastModifiedDate: new Date().toISOString() }
  if (edit.title !== undefined) {
    next.title = edit.title
  }
  if (edit.start !== undefined && !Number.isNaN(new Date(edit.start).getTime())) {
    // Moving the start keeps the length, unless the end is set too.
    const length = new Date(event.endDate).getTime() - new Date(event.startDate).getTime()
    next.startDate = new Date(edit.start).toISOString()
    next.endDate = new Date(new Date(edit.start).getTime() + length).toISOString()
  }
  if (edit.end !== undefined && !Number.isNaN(new Date(edit.end).getTime())) {
    next.endDate = new Date(edit.end).toISOString()
  }
  if (edit.calendarId !== undefined) {
    next.calendarId = edit.calendarId
  }
  return next
}

function when(event: EventRecord): string {
  const start = new Date(event.startDate)
  const day = start.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  if (event.allDay) {
    return `${day} · All day`
  }
  const time = (date: Date) => date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  return `${day} · ${time(start)}–${time(new Date(event.endDate))}`
}

export default defineShellPlugin<CalendarState>({
  id: 'calendar',
  title: 'Calendar',
  icon: CalendarDays,
  initialState: INITIAL_CALENDAR,
  actions: {
    /** Adds an event, by default an hour from the next whole hour in the first calendar that takes changes. */
    add: (context, args) => {
      const edit = (args ?? {}) as Edit
      const records = store(context)
      const calendarId = edit.calendarId ?? records.calendars.all().find((calendar) => calendar.entityType === 'event' && calendar.allowsModifications)!.id
      const id = context.sim().device.platform === 'ios' ? crypto.randomUUID().toUpperCase() : records.events.newId()
      const start = new Date(Math.ceil(Date.now() / 3_600_000) * 3_600_000).toISOString()
      records.events.put(apply(newEvent(id, calendarId, { title: 'New Event', startDate: start }), edit))
      return { id }
    },
    update: (context, args) => {
      const { id, ...edit } = args as Edit & { id: string }
      const events = store(context).events
      const event = events.get(id)
      if (event === null) {
        throw new Error(`No event '${id}'`)
      }
      events.put(apply(event, edit))
    },
    remove: (context, args) => {
      store(context).events.remove((args as { id: string }).id)
    },
  },
  Panel: ({ state, set, run, sim }) => {
    const [open, setOpen] = useState<string | null>(null)
    const records = calendarStore({ get: () => state, set }, sim.device.platform)
    const colors = new Map(records.calendars.all().map((calendar) => [calendar.id, calendar.color]))
    const events = records.events.all().sort((a, b) => a.startDate.localeCompare(b.startDate))
    return (
      <>
        <Field label="Events" value={events.length}>
          <List>
            {events.map((event) => (
              <ListItem
                key={event.id}
                title={
                  <>
                    <span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 4, marginRight: 6, background: colors.get(event.calendarId) ?? 'gray' }} />
                    {event.title || 'New Event'}
                  </>
                }
                detail={when(event)}
                selected={open === event.id}
                onPress={() => setOpen(open === event.id ? null : event.id)}
                actions={<IconButton icon={Trash2} title={`Delete ${event.title || 'event'}`} onClick={() => run('remove', { id: event.id })} />}
              >
                {open === event.id && (
                  <>
                    <TextField label="Title" placeholder="Title" value={event.title} onChange={(title) => run('update', { id: event.id, title })} />
                    <Row>
                      <div style={{ flex: 1 }}>
                        <TextField label="Starts" type="datetime-local" value={local(event.startDate)} onChange={(start) => run('update', { id: event.id, start })} />
                      </div>
                      <div style={{ flex: 1 }}>
                        <TextField label="Ends" type="datetime-local" value={local(event.endDate)} onChange={(end) => run('update', { id: event.id, end })} />
                      </div>
                    </Row>
                  </>
                )}
              </ListItem>
            ))}
          </List>
          <Row>
            <Button onClick={() => setOpen((run('add') as { id: string }).id)}>Add event</Button>
          </Row>
        </Field>
        <Field label="App">
          <Log entries={state.log} />
        </Field>
      </>
    )
  },
})
