import { defineOverrides } from '../../src/node/overrides/define.ts'

const MODULES = [
  'build/NotificationsEmitterModule.js',
  'build/NotificationsHandlerModule.js',
  'build/NotificationScheduler.js',
  'build/NotificationPresenterModule.js',
  'build/NotificationPermissionsModule.js',
  'build/PushTokenManager.js',
  'build/NotificationCategoriesModule.js',
  'build/BadgeModule.web.js',
]

const CHANNELS = [
  'setNotificationChannelAsync',
  'getNotificationChannelsAsync',
  'getNotificationChannelAsync',
  'deleteNotificationChannelAsync',
  'setNotificationChannelGroupAsync',
  'getNotificationChannelGroupsAsync',
  'getNotificationChannelGroupAsync',
  'deleteNotificationChannelGroupAsync',
]

export default defineOverrides('expo-notifications', [
  {
    versions: '>=58 <59',
    note: 'local notifications as banners, the handler and listeners, the OS permission prompt, made-up push tokens',
    files: {
      ...Object.fromEntries(MODULES.map((file) => [file, './NotificationsModule.ts'])),
      ...Object.fromEntries(CHANNELS.map((name) => [`build/${name}.js`, './channels.ts'])),
      'build/getDevicePushTokenAsync.web.js': './getDevicePushTokenAsync.ts',
      'build/getExpoPushTokenAsync.js': './getExpoPushTokenAsync.ts',
    },
  },
])
