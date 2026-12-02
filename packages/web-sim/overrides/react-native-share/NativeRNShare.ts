import { showDialog } from 'web-sim/runtime'

type ShareOptions = { url?: string; urls?: string[]; message?: string; title?: string; subject?: string; type?: string; social?: string }

/** Generic targets on the sheet, so the result names the one picked, as the native module does. */
async function share(options: ShareOptions): Promise<{ success: boolean; message: string }> {
  const url = options.url ?? options.urls?.[0] ?? options.message ?? ''
  const { button } = await showDialog({ kind: 'share', url, title: options.title ?? options.subject, mimeType: options.type })
  return button < 0 ? { success: false, message: 'CANCELED' } : { success: true, message: 'OK' }
}

/**
 * The share sheet in place of the native module. `shareSingle` to a named app opens the same sheet: the simulator has
 * no Instagram or WhatsApp to hand off to. No social app counts as installed.
 */
export default {
  getConstants: () => ({}),
  open: share,
  shareSingle: share,
  isPackageInstalled: async () => false,
  isBase64File: async () => false,
}
