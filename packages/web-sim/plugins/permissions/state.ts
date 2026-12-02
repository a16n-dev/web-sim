import type { PermissionKind, PermissionStatus } from '../../src/runtime/index.ts'

/**
 * What the user has answered for each permission. The shell's `getPermission` / `setPermission` read and write it, so
 * every module's permission calls, the OS prompts, the panel and the CLI agree.
 */
export type PermissionsState = Record<PermissionKind, PermissionStatus>

export const INITIAL_PERMISSIONS: PermissionsState = {
  camera: 'undetermined',
  microphone: 'undetermined',
  photos: 'undetermined',
  location: 'undetermined',
  'location-background': 'undetermined',
  contacts: 'undetermined',
  calendar: 'undetermined',
  reminders: 'undetermined',
  notifications: 'undetermined',
  tracking: 'undetermined',
  motion: 'undetermined',
  'face-id': 'undetermined',
}

/** Each permission, its label, the packages that ask for it, and the platform it exists on (both when absent). */
export const PERMISSIONS: { kind: PermissionKind; label: string; packages: string[]; platform?: 'ios' | 'android' }[] = [
  { kind: 'camera', label: 'Camera', packages: ['expo-camera', 'expo-image-picker'] },
  { kind: 'microphone', label: 'Microphone', packages: ['expo-camera', 'expo-audio', 'expo-av'] },
  { kind: 'photos', label: 'Photos', packages: ['expo-image-picker', 'expo-media-library'] },
  { kind: 'location', label: 'Location', packages: ['expo-location'] },
  { kind: 'location-background', label: 'Location (always)', packages: ['expo-location'] },
  { kind: 'contacts', label: 'Contacts', packages: ['expo-contacts'] },
  { kind: 'calendar', label: 'Calendar', packages: ['expo-calendar'] },
  { kind: 'reminders', label: 'Reminders', packages: ['expo-calendar'], platform: 'ios' },
  { kind: 'notifications', label: 'Notifications', packages: ['expo-notifications'] },
  { kind: 'tracking', label: 'Tracking', packages: ['expo-tracking-transparency'], platform: 'ios' },
  { kind: 'motion', label: 'Motion & Fitness', packages: ['expo-sensors', 'expo-location'], platform: 'ios' },
  { kind: 'face-id', label: 'Face ID', packages: ['expo-local-authentication'], platform: 'ios' },
]
