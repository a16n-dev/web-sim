import { app, platform } from 'web-sim/runtime'

/**
 * Android's notification channels and channel groups. The package's own non-Android files answer as iOS does
 * (nothing), and its `.android.js` files never load in a browser, so each channel file is replaced with this one,
 * which keeps channels per app in localStorage on Android and does nothing on iOS.
 */
type Json = Record<string, unknown>

function key(name: string): string {
  return `web-sim:expo-notifications:${app().slug}:${name}`
}

function read(name: string): Record<string, Json> {
  try {
    return JSON.parse(localStorage.getItem(key(name)) ?? '{}') as Record<string, Json>
  } catch {
    return {}
  }
}

function write(name: string, value: Record<string, Json>): void {
  try {
    localStorage.setItem(key(name), JSON.stringify(value))
  } catch {
    // Storage blocked.
  }
}

function channelFrom(id: string, input: Json, existing?: Json): Json {
  const sound = input.sound === undefined ? (existing?.sound ?? 'default') : input.sound === null ? null : input.sound === 'default' ? 'default' : 'custom'
  return {
    id,
    name: null,
    // AndroidImportance.DEFAULT
    importance: 5,
    bypassDnd: false,
    description: null,
    groupId: null,
    lightColor: '#000000',
    // AndroidNotificationVisibility.UNKNOWN: the system default.
    lockscreenVisibility: 0,
    showBadge: true,
    vibrationPattern: null,
    enableLights: false,
    enableVibrate: false,
    ...existing,
    ...input,
    sound,
    audioAttributes: {
      // AndroidAudioUsage.NOTIFICATION, AndroidAudioContentType.SONIFICATION
      usage: 5,
      contentType: 4,
      flags: { enforceAudibility: false, requestHardwareAudioVideoSynchronization: false },
      ...(existing?.audioAttributes as Json | undefined),
      ...(input.audioAttributes as Json | undefined),
    },
  }
}

export async function setNotificationChannelAsync(channelId: string, channel: Json) {
  if (platform() !== 'android') {
    return null
  }
  const channels = read('channels')
  channels[channelId] = channelFrom(channelId, JSON.parse(JSON.stringify(channel ?? {})) as Json, channels[channelId])
  write('channels', channels)
  return channels[channelId]
}

export async function getNotificationChannelsAsync() {
  return platform() === 'android' ? Object.values(read('channels')) : []
}

export async function getNotificationChannelAsync(channelId: string) {
  return platform() === 'android' ? (read('channels')[channelId] ?? null) : null
}

export async function deleteNotificationChannelAsync(channelId: string) {
  if (platform() === 'android') {
    const channels = read('channels')
    delete channels[channelId]
    write('channels', channels)
  }
}

function groupWithChannels(group: Json): Json {
  return { ...group, channels: Object.values(read('channels')).filter((channel) => channel.groupId === group.id) }
}

export async function setNotificationChannelGroupAsync(groupId: string, group: Json) {
  if (platform() !== 'android') {
    return null
  }
  const groups = read('channel-groups')
  groups[groupId] = { id: groupId, name: group?.name ?? null, description: group?.description ?? null, isBlocked: false }
  write('channel-groups', groups)
  return groupWithChannels(groups[groupId])
}

export async function getNotificationChannelGroupsAsync() {
  return platform() === 'android' ? Object.values(read('channel-groups')).map(groupWithChannels) : []
}

export async function getNotificationChannelGroupAsync(groupId: string) {
  const group = platform() === 'android' ? read('channel-groups')[groupId] : undefined
  return group === undefined ? null : groupWithChannels(group)
}

export async function deleteNotificationChannelGroupAsync(groupId: string) {
  if (platform() === 'android') {
    const groups = read('channel-groups')
    delete groups[groupId]
    write('channel-groups', groups)
  }
}
