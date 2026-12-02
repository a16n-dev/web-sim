import { platform, showDialog } from 'web-sim/runtime'

/**
 * The store's in-app review: the App Store's rating prompt on iOS, Google Play's review sheet on Android. Always
 * shown, as in a development build; a store build may show it at most three times a year.
 */
export default {
  async isAvailableAsync() {
    return true
  },
  async requestReview() {
    const shown = showDialog({ kind: 'store-review' })
    // iOS returns as soon as it asks for the prompt; Play's flow resolves once the user is done with it.
    if (platform() === 'android') {
      await shown
    }
  },
}
