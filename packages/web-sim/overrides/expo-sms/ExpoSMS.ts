import { platform, showDialog } from 'web-sim/runtime'

/**
 * The message compose sheet, prefilled with the recipients, body and attachments. iOS reports whether the message was
 * sent; Android hands it to the messaging app and never knows, so it always answers 'unknown'.
 */
export default {
  async isAvailableAsync() {
    return true
  },
  async sendSMSAsync(addresses: string[], message: string, options: { attachments?: { uri: string; filename?: string }[] } = {}) {
    const { button } = await showDialog({
      kind: 'compose',
      channel: 'sms',
      recipients: addresses,
      body: message,
      attachments: options.attachments?.map((attachment) => attachment.filename ?? attachment.uri),
    })
    if (platform() === 'android') {
      return { result: 'unknown' as const }
    }
    return { result: button === 1 ? ('sent' as const) : ('cancelled' as const) }
  },
}
