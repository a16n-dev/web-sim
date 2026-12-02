import { NativeModule, registerWebModule } from 'expo'
import { app, platform, plugin, showDialog } from 'web-sim/runtime'
import { type ClipboardState, contentChanged, contentTypes, imageSize, INITIAL_CLIPBOARD, isUrl, toDataUri, write } from '../../state.ts'

/**
 * `ExpoClipboard` over the phone's own pasteboard, kept in the clipboard plugin's state: the app copies and pastes
 * there, never to the computer's clipboard, and the panel shows it. The change event fires on every change to it,
 * the panel's edits included. On iOS, with "Ask before pasting" on, reading what came from outside the app asks first.
 */
export const clipboardEventName = 'onClipboardChanged'

type ContentType = ReturnType<typeof contentTypes>[number]

const clipboard = () => plugin<ClipboardState>('clipboard', INITIAL_CLIPBOARD)

function htmlToText(html: string): string {
  return new DOMParser().parseFromString(html, 'text/html').body.textContent ?? ''
}

/** iOS's paste prompt, when it applies. Resolves whether the app may read the pasteboard. */
async function mayPaste(): Promise<boolean> {
  const state = clipboard().get()
  if (platform() !== 'ios' || !state.pastePrompt || state.source === 'app' || state.pasteAllowed || contentTypes(state).length === 0) {
    return true
  }
  const { button } = await showDialog({
    kind: 'alert',
    title: `“${app().name}” would like to paste`,
    message: 'Do you want to allow this?',
    buttons: [{ text: 'Don’t Allow Paste', style: 'cancel' }, { text: 'Allow Paste' }],
  })
  if (button !== 1) {
    return false
  }
  // Allowed for these contents, until the next change.
  if (clipboard().get().changeCount === state.changeCount) {
    clipboard().set({ pasteAllowed: true })
  }
  return true
}

/** The image in the format asked for, through a canvas when it is stored in another. */
async function convert(data: string, format: string | undefined, quality: number | undefined): Promise<string> {
  const mime = format === 'jpeg' ? 'image/jpeg' : 'image/png'
  if (data.startsWith(`data:${mime}`)) {
    return data
  }
  const image = new Image()
  image.src = data
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = image.naturalWidth
  canvas.height = image.naturalHeight
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return canvas.toDataURL(mime, quality)
}

class ExpoClipboard extends NativeModule<{ onClipboardChanged: (event: { contentTypes: ContentType[] }) => void }> {
  private stop: (() => void) | null = null

  startObserving() {
    this.stop ??= clipboard().watch((next, previous) => {
      if (contentChanged(next, previous)) {
        this.emit(clipboardEventName, { contentTypes: contentTypes(next) })
      }
    })
  }

  stopObserving() {
    this.stop?.()
    this.stop = null
  }

  async getStringAsync(options: { preferredFormat?: string } = {}) {
    if (!(await mayPaste())) {
      return ''
    }
    const state = clipboard().get()
    if (options.preferredFormat === 'html' && state.html !== null) {
      return state.html
    }
    return state.text ?? state.url ?? ''
  }

  async setStringAsync(text: string, options: { inputFormat?: string } = {}) {
    const state = clipboard().get()
    clipboard().set(options.inputFormat === 'html' ? write(state, { text: htmlToText(text), html: text }, 'app') : write(state, { text }, 'app'))
    return true
  }

  async hasStringAsync() {
    const state = clipboard().get()
    return (state.text !== null && state.text !== '') || state.url !== null
  }

  async getImageAsync(options: { format?: string; jpegQuality?: number } = {}) {
    if (!(await mayPaste())) {
      return null
    }
    const { image } = clipboard().get()
    if (image === null) {
      return null
    }
    return { data: await convert(image.data, options.format, options.jpegQuality), size: { width: image.width, height: image.height } }
  }

  async setImageAsync(base64: string) {
    const data = toDataUri(base64)
    const size = await imageSize(data)
    clipboard().set(write(clipboard().get(), { image: { data, ...size } }, 'app'))
  }

  async hasImageAsync() {
    return clipboard().get().image !== null
  }
}

// iOS only, as on the device: a URL item, or text that is a URL.
class ExpoClipboardIos extends ExpoClipboard {
  async getUrlAsync() {
    if (!(await mayPaste())) {
      return null
    }
    const { url, text } = clipboard().get()
    return url ?? (isUrl(text) ? text : null)
  }

  async setUrlAsync(url: string) {
    clipboard().set(write(clipboard().get(), { url, text: url }, 'app'))
  }

  async hasUrlAsync() {
    const { url, text } = clipboard().get()
    return url !== null || isUrl(text)
  }
}

export default registerWebModule(platform() === 'ios' ? ExpoClipboardIos : ExpoClipboard, 'ExpoClipboard')
