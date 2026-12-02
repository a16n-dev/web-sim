import type { Platform } from 'web-sim/runtime'
import type { Json } from './state.ts'

/** The content as the native module reports it back: every field present, `sound: true` as 'default'. */
export function normalizeContent(input: Json, platform: Platform): Json {
  const sound = input.sound === true ? 'default' : typeof input.sound === 'string' ? input.sound : null
  const common = {
    title: input.title ?? null,
    subtitle: input.subtitle ?? null,
    body: input.body ?? null,
    data: input.data ?? {},
    categoryIdentifier: input.categoryIdentifier ?? null,
    sound: sound === null || ['default', 'defaultCritical', 'defaultRingtone'].includes(sound) ? sound : 'custom',
  }
  if (platform === 'android') {
    return {
      ...common,
      badge: input.badge ?? null,
      color: input.color ?? null,
      priority: input.priority ?? 'default',
      vibrationPattern: input.vibrate ?? null,
      autoDismiss: input.autoDismiss ?? true,
      sticky: input.sticky ?? false,
      threadIdentifier: input.threadIdentifier ?? null,
    }
  }
  return {
    ...common,
    badge: input.badge ?? null,
    launchImageName: input.launchImageName ?? null,
    attachments: input.attachments ?? [],
    threadIdentifier: input.threadIdentifier ?? null,
    interruptionLevel: input.interruptionLevel ?? 'active',
    targetContentIdentifier: null,
  }
}
