import type { PermissionKind, Platform } from '../../runtime/index.ts'

export type PromptButton = { text: string; result: number; bold?: boolean }

export type PermissionPrompt = {
  title: string
  message?: string
  buttons: PromptButton[]
  /** Buttons stacked rather than side by side. */
  stacked: boolean
}

const DENY = 0
const ALLOW = 1
const ALLOW_ONCE = 2

const IOS_SUBJECT: Partial<Record<PermissionKind, string>> = {
  camera: 'the Camera',
  microphone: 'the Microphone',
  photos: 'Your Photos',
  contacts: 'Your Contacts',
  calendar: 'Your Calendar',
  reminders: 'Your Reminders',
  motion: 'Your Motion & Fitness Activity',
}

const USAGE_KEYS: Partial<Record<PermissionKind, string>> = {
  camera: 'NSCameraUsageDescription',
  microphone: 'NSMicrophoneUsageDescription',
  photos: 'NSPhotoLibraryUsageDescription',
  location: 'NSLocationWhenInUseUsageDescription',
  'location-background': 'NSLocationAlwaysAndWhenInUseUsageDescription',
  contacts: 'NSContactsUsageDescription',
  calendar: 'NSCalendarsUsageDescription',
  reminders: 'NSRemindersUsageDescription',
  tracking: 'NSUserTrackingUsageDescription',
  motion: 'NSMotionUsageDescription',
  'face-id': 'NSFaceIDUsageDescription',
}

const ANDROID_ASK: Partial<Record<PermissionKind, string>> = {
  camera: 'take pictures and record video',
  microphone: 'record audio',
  photos: 'access photos and videos on this device',
  location: "access this device's location",
  'location-background': "access this device's location all the time",
  contacts: 'access your contacts',
  calendar: 'access your calendar',
  reminders: 'access your calendar',
  notifications: 'send you notifications',
  motion: 'access your physical activity',
}

/**
 * Each OS's own wording for its permission prompts. On iOS the app's usage description from `app.json` is the
 * message, as iOS shows it.
 */
export function permissionPrompt(
  platform: Platform,
  kind: PermissionKind,
  app: string,
  usageDescriptions: Record<string, string>,
  message?: string,
): PermissionPrompt {
  if (platform === 'android') {
    if (kind === 'location-background') {
      return {
        title: `Allow ${app} to access this device's location all the time?`,
        stacked: true,
        buttons: [
          { text: 'Allow all the time', result: ALLOW },
          { text: 'Allow only while using the app', result: DENY },
          { text: "Don't allow", result: DENY },
        ],
      }
    }
    const location = kind === 'location'
    return {
      title: `Allow ${app} to ${ANDROID_ASK[kind] ?? 'access this feature'}?`,
      stacked: true,
      buttons: location
        ? [
            { text: 'While using the app', result: ALLOW },
            { text: 'Only this time', result: ALLOW_ONCE },
            { text: "Don't allow", result: DENY },
          ]
        : [
            { text: 'Allow', result: ALLOW },
            { text: "Don't allow", result: DENY },
          ],
    }
  }
  const description = message ?? (USAGE_KEYS[kind] ? usageDescriptions[USAGE_KEYS[kind]!] : undefined)
  const quoted = `“${app}”`
  switch (kind) {
    case 'location-background':
      // Asked once the app has location while in use: the upgrade to Always.
      return {
        title: `Allow ${quoted} to also use your location even when you are not using the app?`,
        message: description,
        stacked: true,
        buttons: [
          { text: 'Keep Only While Using', result: DENY },
          { text: 'Change to Always Allow', result: ALLOW },
        ],
      }
    case 'location':
      return {
        title: `Allow ${quoted} to use your location?`,
        message: description,
        stacked: true,
        buttons: [
          { text: 'Allow Once', result: ALLOW_ONCE },
          { text: 'Allow While Using App', result: ALLOW },
          { text: 'Don’t Allow', result: DENY },
        ],
      }
    case 'notifications':
      return {
        title: `${quoted} Would Like to Send You Notifications`,
        message: 'Notifications may include alerts, sounds, and icon badges. These can be configured in Settings.',
        stacked: false,
        buttons: [
          { text: 'Don’t Allow', result: DENY },
          { text: 'Allow', result: ALLOW, bold: true },
        ],
      }
    case 'tracking':
      return {
        title: `Allow ${quoted} to track your activity across other companies’ apps and websites?`,
        message: description,
        stacked: true,
        buttons: [
          { text: 'Ask App Not to Track', result: DENY },
          { text: 'Allow', result: ALLOW },
        ],
      }
    case 'face-id':
      return {
        title: `Do you want to allow ${quoted} to use Face ID?`,
        message: description,
        stacked: false,
        buttons: [
          { text: 'Don’t Allow', result: DENY },
          { text: 'OK', result: ALLOW, bold: true },
        ],
      }
    case 'photos':
      return {
        title: `${quoted} Would Like to Access Your Photos`,
        message: description,
        stacked: true,
        buttons: [
          { text: 'Allow Full Access', result: ALLOW },
          { text: 'Don’t Allow', result: DENY, bold: true },
        ],
      }
    default:
      return {
        title: `${quoted} Would Like to Access ${IOS_SUBJECT[kind] ?? 'This Feature'}`,
        message: description,
        stacked: false,
        buttons: [
          { text: 'Don’t Allow', result: DENY },
          { text: 'Allow', result: ALLOW, bold: true },
        ],
      }
  }
}
