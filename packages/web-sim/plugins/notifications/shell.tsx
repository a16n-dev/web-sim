import { BellIcon, LightningIcon, PaperPlaneTiltIcon, TrashIcon, XIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import { app } from 'web-sim/runtime'
import { Button, Copyable, defineShellPlugin, Field, IconButton, List, ListItem, NumberField, Row, Section, Select, TextField } from 'web-sim/shell'
import { NotificationCenter } from './center.ts'
import { INITIAL_NOTIFICATIONS, type Json, type NotificationsState, type Push } from './state.ts'
import { configProjectId, devicePushToken, expoPushToken } from './tokens.ts'
import { phoneTimeZone } from './trigger.ts'

/** The shell's one notification centre, made by `setup`; its timers are not state. */
let center: NotificationCenter | null = null

function requireCenter(): NotificationCenter {
  if (center === null) {
    throw new Error('The notifications plugin has not started')
  }
  return center
}

function when(time: number): string {
  return new Date(time).toLocaleString('en-US', {
    timeZone: phoneTimeZone(),
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

function heading(content: Json, identifier: string): string {
  return [content.title, content.body].find((value) => typeof value === 'string' && value !== '') as string | undefined ?? identifier
}

function triggerLabel(trigger: Json | null): string {
  if (trigger === null) {
    return 'now'
  }
  switch (trigger.type) {
    case 'timeInterval':
      return `${trigger.repeats === true ? 'every' : 'after'} ${trigger.seconds}s`
    case 'calendar':
      return trigger.repeats === true ? 'calendar, repeats' : 'calendar'
    default:
      return String(trigger.type)
  }
}

type Draft = { title: string; subtitle: string; body: string; data: string; badge: string; channelId: string }

const EMPTY_DRAFT: Draft = { title: 'New message', subtitle: '', body: 'Hello from web-sim', data: '', badge: '', channelId: '' }

function parseDraft(draft: Draft): Push | null {
  let data: Json
  try {
    data = draft.data.trim() === '' ? {} : (JSON.parse(draft.data) as Json)
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return null
    }
  } catch {
    return null
  }
  const badge = draft.badge.trim() === '' ? undefined : Number(draft.badge)
  if (badge !== undefined && !Number.isInteger(badge)) {
    return null
  }
  return {
    title: draft.title || undefined,
    subtitle: draft.subtitle || undefined,
    body: draft.body || undefined,
    data,
    badge,
    channelId: draft.channelId || undefined,
  }
}

export default defineShellPlugin<NotificationsState>({
  id: 'notifications',
  title: 'Notifications',
  icon: BellIcon,
  initialState: INITIAL_NOTIFICATIONS,
  setup: (context) => {
    center = new NotificationCenter(context)
    const stop = center.start()
    return () => {
      stop()
      center = null
    }
  },
  appStarted: () => center?.appStarted(),
  actions: {
    /** `{title, subtitle, body, data, badge, channelId, sound}`: a remote notification, arriving as a push does. */
    push: (_context, args) => requireCenter().push((args ?? {}) as Push),
    /** Delivers every scheduled notification now. */
    fireAll: (context) => {
      const { scheduled } = context.state()
      for (const { request } of scheduled) {
        requireCenter().fire(request.identifier)
      }
      return scheduled.length
    },
    fire: (_context, args) => requireCenter().fire((args as { identifier: string }).identifier),
    cancel: (context, args) => {
      const identifier = (args as { identifier?: string } | undefined)?.identifier
      context.set({ scheduled: identifier === undefined ? [] : context.state().scheduled.filter((item) => item.request.identifier !== identifier) })
    },
    dismiss: (context, args) => {
      const identifier = (args as { identifier?: string } | undefined)?.identifier
      context.set({ delivered: identifier === undefined ? [] : context.state().delivered.filter((item) => item.request.identifier !== identifier) })
    },
    clearBadge: (context) => context.set({ badge: 0 }),
  },
  Panel: ({ state, set, run, sim }) => {
    const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT)
    const push = parseDraft(draft)
    const platform = sim.device.platform
    const deviceToken = devicePushToken(app().slug, platform, state.tokenGeneration)
    const channels = Object.values(state.channels)
    return (
      <>
        <Section title="Remote push">
          <TextField label="Title" placeholder="Title" value={draft.title} onChange={(title) => setDraft({ ...draft, title })} />
          {platform === 'ios' && <TextField label="Subtitle" placeholder="Subtitle" value={draft.subtitle} onChange={(subtitle) => setDraft({ ...draft, subtitle })} />}
          <TextField label="Body" placeholder="Body" multiline value={draft.body} onChange={(body) => setDraft({ ...draft, body })} />
          <TextField label="Data (JSON)" placeholder="Data (JSON)" multiline value={draft.data} onChange={(data) => setDraft({ ...draft, data })} />
          <Row>
            <TextField label="Badge" placeholder="Badge" value={draft.badge} onChange={(badge) => setDraft({ ...draft, badge })} />
            {platform === 'android' && (
              <Select
                label="Channel"
                value={draft.channelId}
                options={[{ value: '', label: 'Default channel' }, ...channels.map((channel) => ({ value: String(channel.id), label: String(channel.name ?? channel.id) }))]}
                onChange={(channelId) => setDraft({ ...draft, channelId })}
              />
            )}
          </Row>
          <Row>
            <Button disabled={push === null} title={push === null ? 'Invalid data or badge' : undefined} onClick={() => push !== null && run('push', push)}>
              Send
            </Button>
          </Row>
        </Section>
        <Section title={`Scheduled · ${state.scheduled.length}`} actions={<IconButton icon={LightningIcon} title="Fire all now" disabled={state.scheduled.length === 0} onClick={() => run('fireAll')} />}>
          <List empty="Nothing scheduled">
            {state.scheduled.map(({ request, next }) => (
              <ListItem
                key={request.identifier}
                title={heading(request.content, request.identifier)}
                detail={`${when(next)} · ${triggerLabel(request.trigger)}`}
                actions={
                  <>
                    <IconButton icon={PaperPlaneTiltIcon} title={`Fire ${request.identifier} now`} onClick={() => run('fire', { identifier: request.identifier })} />
                    <IconButton icon={XIcon} title={`Cancel ${request.identifier}`} onClick={() => run('cancel', { identifier: request.identifier })} />
                  </>
                }
              />
            ))}
          </List>
        </Section>
        <Section
          title={`Delivered · ${state.delivered.length}`}
          actions={<IconButton icon={TrashIcon} title="Clear notification centre" disabled={state.delivered.length === 0} onClick={() => run('dismiss')} />}
        >
          <List empty="None">
            {[...state.delivered].reverse().map(({ request, date }) => (
              <ListItem
                key={request.identifier}
                title={heading(request.content, request.identifier)}
                detail={`${when(date)}${request.trigger?.type === 'push' ? ' · push' : ''}`}
                actions={<IconButton icon={XIcon} title={`Dismiss ${request.identifier}`} onClick={() => run('dismiss', { identifier: request.identifier })} />}
              />
            ))}
          </List>
        </Section>
        <Field label="Badge">
          <Row>
            <NumberField label="Badge" value={state.badge} min={0} onChange={(badge) => set({ badge: Math.max(0, Math.floor(badge)) })} />
            <Button onClick={() => run('clearBadge')}>Clear</Button>
          </Row>
        </Field>
        <Section title="Push tokens">
          <Field label={platform === 'ios' ? 'APNs device token' : 'FCM device token'}>
            <Copyable label="device token" value={deviceToken} />
          </Field>
          <Field label="Expo push token">
            <Copyable label="Expo push token" value={expoPushToken(deviceToken, configProjectId(app().config))} />
          </Field>
        </Section>
      </>
    )
  },
})
