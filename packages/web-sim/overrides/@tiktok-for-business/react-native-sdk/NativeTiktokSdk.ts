import { log, requestPermission } from 'web-sim/runtime'

function record(summary: string, data?: unknown): Promise<null> {
  log('analytics.tiktok', `TikTok: ${summary}`, data)
  return Promise.resolve(null)
}

/**
 * The TikTok Business SDK's native module. Each call resolves as the SDK would and is logged as an
 * `analytics.tiktok` event, so a test can check what the app reported; nothing reaches TikTok.
 */
export default {
  initialize: (config: { appId?: string }) => {
    log('analytics.tiktok', 'TikTok: initialize', { appId: config.appId })
    return Promise.resolve({ success: true, message: 'Initialized' })
  },
  trackEvent: (name: string, properties?: unknown) => record(name, properties),
  trackContentEvent: (name: string, properties?: unknown) => record(name, properties),
  trackCustomEvent: (name: string, properties?: unknown) => record(name, properties),
  trackAdRevenueEvent: (properties?: unknown) => record('ad revenue', properties),
  startTrack: () => record('start tracking'),
  flush: () => record('flush'),
  identify: (payload?: unknown) => record('identify', payload),
  logout: () => record('logout'),
  fetchDeferredDeeplink: () => Promise.resolve({}),
  trackGooglePlayPurchase: (payload?: unknown) => record('Google Play purchase', payload),
  /** iOS's App Tracking Transparency prompt, shared with expo-tracking-transparency. */
  requestTrackingAuthorization: async () => ((await requestPermission('tracking')).granted ? 'authorized' : 'denied'),
}
