import { defineOverrides } from '../../../src/node/overrides/define.ts'

/**
 * On a phone the default Firebase app exists before any JS runs, made by the native SDK from GoogleService-Info.plist
 * or google-services.json. The web build has no native apps, so `getApp()` throws unless the app calls
 * `initializeApp` itself, which native apps never do. This gives the web build the same default app, from the same
 * files.
 */
const NATIVE_APPS = `(() => {
  const services = __webSim.app().googleServices ?? {};
  const options = services[__webSim.getState().device.platform];
  if (options === undefined || options.appId === undefined) {
    return [];
  }
  const { clientId, ...webOptions } = options;
  if (!getApps().some((existing) => existing.name === '[DEFAULT]')) {
    initializeApp(webOptions, { name: '[DEFAULT]' });
  }
  return [{ appConfig: { name: '[DEFAULT]', automaticDataCollectionEnabled: true, automaticResourceManagement: false }, options }];
})()`

export default defineOverrides('@react-native-firebase/app', [
  {
    versions: '>=27 <28',
    note: 'the default app made from the app’s Firebase config files, as the native SDK makes it',
    patch: [
      {
        file: 'dist/module/internal/web/RNFBAppModule.js',
        replace: (source) =>
          `import * as __webSim from 'web-sim/runtime';\n${source.replace('NATIVE_FIREBASE_APPS: [],', `NATIVE_FIREBASE_APPS: ${NATIVE_APPS},`)}`,
      },
    ],
  },
])
