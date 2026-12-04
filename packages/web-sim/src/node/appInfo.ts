import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { readBundledFonts } from './fonts.ts'
import type { AppInfo, FirebaseOptions, UserInterfaceStyle } from '../runtime/index.ts'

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

const DYNAMIC_CONFIG_FILES = ['app.config.ts', 'app.config.js', 'app.config.mjs', 'app.config.cjs']

/**
 * The app's Expo config, as Expo's CLI resolves it: a dynamic `app.config.ts` / `.js` through the project's own
 * `expo/config`, with `app.json` passed to it. Without one, `app.json` as it is.
 */
function readExpoConfig(root: string): Record<string, any> {
  if (DYNAMIC_CONFIG_FILES.some((name) => existsSync(path.join(root, name)))) {
    try {
      const require = createRequire(path.join(root, 'package.json'))
      const { getConfig } = require('expo/config') as {
        getConfig: (root: string, options: Record<string, unknown>) => { exp: Record<string, any> }
      }
      return getConfig(root, { skipSDKVersionRequirement: true, isPublicConfig: true }).exp
    } catch (error) {
      console.warn(`web-sim: could not read the app's dynamic config, so app.json is used: ${(error as Error).message}`)
    }
  }
  const file = path.join(root, 'app.json')
  const json = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as { expo?: Record<string, unknown> }) : {}
  return (json.expo ?? json) as Record<string, any>
}

/**
 * What the simulator draws from the app's Expo config: the app's name in system prompts, its splash screen, and the
 * usage descriptions iOS quotes in permission prompts.
 */
export function readAppInfo(root: string, fallbackName: string, base: string): AppInfo {
  const expo = readExpoConfig(root)
  const plugins: Plugin[] = Array.isArray(expo.plugins) ? expo.plugins : []
  const pluginOptions = (name: string) => {
    const entry = plugins.find((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin) === name)
    return Array.isArray(entry) ? entry[1] : null
  }
  const asset = (value: unknown) => (typeof value === 'string' ? `${base}${path.posix.normalize(value.replace(/^\.\//, ''))}` : undefined)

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
    googleServices: readGoogleServices(root, expo),
    dependencies: readDependencies(root),
    userInterfaceStyle: readUserInterfaceStyle(root, expo),
    fonts: readBundledFonts(root, expo, base),
  }
}

const STYLES = new Set(['light', 'dark', 'automatic'])
const style = (value: unknown): UserInterfaceStyle | undefined => (STYLES.has(value as string) ? (value as UserInterfaceStyle) : undefined)

/**
 * The appearance the app pins, as a native build of it would. On iOS, Expo's prebuild always writes
 * `UIUserInterfaceStyle` from `ios.userInterfaceStyle`, then `userInterfaceStyle`, else `light`: an Expo app with
 * neither stays light in dark mode, keyboard and alerts too. On Android only `expo-system-ui` applies it, and without
 * a value the app follows the device. An app without `expo` follows the device.
 */
function readUserInterfaceStyle(root: string, expo: Record<string, any>): AppInfo['userInterfaceStyle'] {
  const dependencies = readDependencies(root)
  const isExpo = dependencies.includes('expo')
  const shared = style(expo.userInterfaceStyle)
  const systemUi = dependencies.includes('expo-system-ui')
  return {
    ios: isExpo ? (style(expo.ios?.userInterfaceStyle) ?? shared ?? 'light') : 'automatic',
    android: systemUi ? (style(expo.android?.userInterfaceStyle) ?? shared ?? 'automatic') : 'automatic',
  }
}

function readGoogleServices(root: string, expo: Record<string, any>): AppInfo['googleServices'] {
  const read = (file: unknown) => {
    const full = typeof file === 'string' ? path.resolve(root, file) : null
    return full !== null && existsSync(full) ? readFileSync(full, 'utf8') : null
  }
  const plist = read(expo.ios?.googleServicesFile)
  const json = read(expo.android?.googleServicesFile)
  try {
    return {
      ios: plist === null ? undefined : firebaseOptionsFromPlist(plist),
      android: json === null ? undefined : firebaseOptionsFromJson(JSON.parse(json), expo.android?.package),
    }
  } catch (error) {
    console.warn(`web-sim: could not read the app's Firebase config: ${(error as Error).message}`)
    return undefined
  }
}

const PLIST_KEYS: Record<string, keyof FirebaseOptions> = {
  API_KEY: 'apiKey',
  GOOGLE_APP_ID: 'appId',
  PROJECT_ID: 'projectId',
  GCM_SENDER_ID: 'messagingSenderId',
  STORAGE_BUCKET: 'storageBucket',
  DATABASE_URL: 'databaseURL',
  CLIENT_ID: 'clientId',
}

/** `GoogleService-Info.plist` holds only string values, so its key/string pairs are all there is to read. */
function firebaseOptionsFromPlist(plist: string): FirebaseOptions {
  const options: FirebaseOptions = {}
  for (const [, key, value] of plist.matchAll(/<key>([^<]+)<\/key>\s*<string>([^<]*)<\/string>/g)) {
    const option = PLIST_KEYS[key]
    if (option !== undefined) {
      options[option] = value
    }
  }
  return options
}

type GoogleServicesJson = {
  project_info?: { project_id?: string; project_number?: string; storage_bucket?: string; firebase_url?: string }
  client?: {
    client_info?: { mobilesdk_app_id?: string; android_client_info?: { package_name?: string } }
    api_key?: { current_key?: string }[]
    oauth_client?: { client_id?: string; client_type?: number }[]
  }[]
}

function firebaseOptionsFromJson(json: GoogleServicesJson, packageName: unknown): FirebaseOptions {
  const client = json.client?.find((entry) => entry.client_info?.android_client_info?.package_name === packageName) ?? json.client?.[0]
  return {
    apiKey: client?.api_key?.[0]?.current_key,
    appId: client?.client_info?.mobilesdk_app_id,
    projectId: json.project_info?.project_id,
    messagingSenderId: json.project_info?.project_number,
    storageBucket: json.project_info?.storage_bucket,
    databaseURL: json.project_info?.firebase_url,
    clientId: client?.oauth_client?.find((entry) => entry.client_type === 3)?.client_id,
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
