import { showDialog } from 'web-sim/runtime'

/**
 * Sharing from the app: the platform's share sheet, with generic targets. Resolves once the user picks a target or
 * closes the sheet, as the device does. Nothing is shared into the app.
 */
export default {
  async isAvailableAsync() {
    return true
  },
  async shareAsync(url: string, options: { dialogTitle?: string; mimeType?: string } = {}) {
    await showDialog({ kind: 'share', url, title: options.dialogTitle, mimeType: options.mimeType })
  },
  getSharedPayloads() {
    return []
  },
  async getResolvedSharedPayloadsAsync() {
    return []
  },
  clearSharedPayloads() {},
}
