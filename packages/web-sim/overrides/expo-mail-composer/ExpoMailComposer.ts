import { platform, showDialog } from 'web-sim/runtime'

/**
 * The mail compose sheet, prefilled from the options. iOS reports sent, saved or cancelled; Android hands the mail to
 * the mail app and always answers as if it were sent.
 */
type Options = {
  recipients?: string[]
  ccRecipients?: string[]
  bccRecipients?: string[]
  subject?: string
  body?: string
  isHtml?: boolean
  attachments?: string[]
}

export default {
  getClients() {
    return platform() === 'ios' ? [{ label: 'Mail', url: 'message://' }] : [{ label: 'Gmail', packageName: 'com.google.android.gm' }]
  },
  async isAvailableAsync() {
    return true
  },
  async composeAsync(options: Options) {
    const { button } = await showDialog({
      kind: 'compose',
      channel: 'mail',
      recipients: options.recipients ?? [],
      ccRecipients: options.ccRecipients,
      bccRecipients: options.bccRecipients,
      subject: options.subject,
      body: options.body,
      attachments: options.attachments,
    })
    if (platform() === 'android') {
      return { status: 'sent' }
    }
    return { status: button === 1 ? 'sent' : button === 2 ? 'saved' : 'cancelled' }
  },
}
