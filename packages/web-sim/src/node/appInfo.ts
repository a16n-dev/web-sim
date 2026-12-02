import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { AppInfo } from '../runtime/index.ts'

/** Config plugin options that set iOS usage descriptions, by plugin. */
const PLUGIN_USAGE_KEYS: Record<string, Record<string, string>> = {
  'expo-camera': { cameraPermission: 'NSCameraUsageDescription', microphonePermission: 'NSMicrophoneUsageDescription' },
  'expo-image-picker': { photosPermission: 'NSPhotoLibraryUsageDescription', cameraPermission: 'NSCameraUsageDescription', microphonePermission: 'NSMicrophoneUsageDescription' },
  'expo-media-library': { photosPermission: 'NSPhotoLibraryUsageDescription', savePhotosPermission: 'NSPhotoLibraryAddUsageDescription' },
  'expo-location': {
    locationWhenInUsePermission: 'NSLocationWhenInUseUsageDescription',
    locationAlwaysAndWhenInUsePermission: 'NSLocationAlwaysAndWhenInUseUsageDescription',
  },
  'expo-contacts': { contactsPermission: 'NSContactsUsageDescription' },
  'expo-calendar': { calendarPermission: 'NSCalendarsUsageDescription', remindersPermission: 'NSRemindersUsageDescription' },
  'expo-local-authentication': { faceIDPermission: 'NSFaceIDUsageDescription' },
  'expo-tracking-transparency': { userTrackingPermission: 'NSUserTrackingUsageDescription' },
  'expo-sensors': { motionPermission: 'NSMotionUsageDescription' },
  'expo-audio': { microphonePermission: 'NSMicrophoneUsageDescription' },
}

type Plugin = string | [string, Record<string, unknown>]

/**
 * What the simulator draws from `app.json`: the app's name in system prompts, its splash screen, and the usage
 * descriptions iOS quotes in permission prompts. Dynamic `app.config.js` files are not read.
 */
export function readAppInfo(root: string, fallbackName: string): AppInfo {
  const file = path.join(root, 'app.json')
  const json = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { expo?: Record<string, unknown> }) : {}
  const expo = (json.expo ?? json) as Record<string, any>
  const plugins: Plugin[] = Array.isArray(expo.plugins) ? expo.plugins : []
  const pluginOptions = (name: string) => {
    const entry = plugins.find((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === name)
    return Array.isArray(entry) ? entry[1] : null
  }
  const asset = (value: unknown) => (typeof value === 'string' ? `/${path.posix.normalize(value.replace(/^\.\//, ''))}` : undefined)

  const splashPlugin = pluginOptions('expo-splash-screen') as Record<string, any> | null
  const splashConfig = splashPlugin ?? (expo.splash as Record<string, any> | undefined) ?? null
  const splash =
    splashConfig === null
      ? null
      : {
          backgroundColor: splashConfig.backgroundColor ?? '#ffffff',
          darkBackgroundColor: splashConfig.dark?.backgroundColor,
          image: asset(splashConfig.image),
          imageWidth: splashConfig.imageWidth ?? 200,
        }

  const usageDescriptions: Record<string, string> = { ...(expo.ios?.infoPlist ?? {}) }
  for (const [plugin, keys] of Object.entries(PLUGIN_USAGE_KEYS)) {
    const options = pluginOptions(plugin)
    for (const [option, key] of Object.entries(keys)) {
      if (typeof options?.[option] === 'string') {
        usageDescriptions[key] = options[option] as string
      }
    }
  }
  return {
    name: typeof expo.name === 'string' ? expo.name : fallbackName,
    slug: typeof expo.slug === 'string' ? expo.slug : fallbackName,
    version: typeof expo.version === 'string' ? expo.version : '1.0.0',
    icon: asset(expo.icon),
    bundleId: expo.ios?.bundleIdentifier ?? expo.android?.package ?? `com.example.${String(expo.slug ?? fallbackName).replace(/[^a-z0-9]/gi, '')}`,
    splash,
    usageDescriptions: Object.fromEntries(Object.entries(usageDescriptions).filter(([key, value]) => key.endsWith('UsageDescription') && typeof value === 'string')),
    config: expo,
    dependencies: readDependencies(root),
  }
}

function readDependencies(root: string): string[] {
  const file = path.join(root, 'package.json')
  if (!existsSync(file)) {
    return []
  }
  const json = JSON.parse(readFileSync(file, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
  return Object.keys({ ...json.dependencies, ...json.devDependencies }).sort()
}
