import { platform, plugin } from 'web-sim/runtime'
import { clone, INITIAL_NOTIFICATIONS, type Json, type NotificationsState } from '../../state.ts'

/**
 * Android's notification channels and channel groups. The package's own non-Android files answer as iOS does
 * (nothing), and its `.android.js` files never load in a browser, so each channel file is replaced with this one,
 * which keeps them in the notifications plugin's state on Android (the panel's push form offers them) and does
 * nothing on iOS.
 */
const notifications = () => plugin<NotificationsState>('notifications', INITIAL_NOTIFICATIONS)

type Kind = 'channels' | 'channelGroups'

function read(kind: Kind): Record<string, Json> {
  return { ...notifications().get()[kind] }
}

function write(kind: Kind, value: Record<string, Json>): void {
  notifications().set({ [kind]: value })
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
  channels[channelId] = channelFrom(channelId, clone(channel ?? {}), channels[channelId])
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
  const groups = read('channelGroups')
  groups[groupId] = { id: groupId, name: group?.name ?? null, description: group?.description ?? null, isBlocked: false }
  write('channelGroups', groups)
  return groupWithChannels(groups[groupId])
}

export async function getNotificationChannelGroupsAsync() {
  return platform() === 'android' ? Object.values(read('channelGroups')).map(groupWithChannels) : []
}

export async function getNotificationChannelGroupAsync(groupId: string) {
  const group = platform() === 'android' ? read('channelGroups')[groupId] : undefined
  return group === undefined ? null : groupWithChannels(group)
}

export async function deleteNotificationChannelGroupAsync(groupId: string) {
  if (platform() === 'android') {
    const groups = read('channelGroups')
    delete groups[groupId]
    write('channelGroups', groups)
  }
}
