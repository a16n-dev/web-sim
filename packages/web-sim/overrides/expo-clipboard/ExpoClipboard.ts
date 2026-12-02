import { NativeModule, registerWebModule } from 'expo'
import { platform } from 'web-sim/runtime'
// @ts-expect-error -- the file this one replaces: the package's web module, over the browser's clipboard
import WebClipboard from 'web-sim:original'

/**
 * The package's web module, over the browser's clipboard (so the app pastes what was copied on the computer, as a
 * simulator's pasteboard does), made an event emitter: `addClipboardListener` throws on the web build. The change
 * event fires when the app writes to the clipboard or the user copies or cuts in it. iOS's URL methods are there too.
 */
export const clipboardEventName = 'onClipboardChanged'

type ContentType = 'plain-text' | 'html' | 'image' | 'url'
type Web = Record<string, (...args: unknown[]) => Promise<unknown>>

const web = WebClipboard as Web

function isUrl(text: string): boolean {
  try {
    return /^[a-z][a-z0-9+.-]*:/i.test(text) && new URL(text).href !== ''
  } catch {
    return false
  }
}

class ExpoClipboard extends NativeModule<{ onClipboardChanged: (event: { contentTypes: ContentType[] }) => void }> {
  onCopy = () => this.changed(['plain-text'])

  changed(contentTypes: ContentType[]) {
    this.emit(clipboardEventName, { contentTypes })
  }

  startObserving() {
    document.addEventListener('copy', this.onCopy)
    document.addEventListener('cut', this.onCopy)
  }

  stopObserving() {
    document.removeEventListener('copy', this.onCopy)
    document.removeEventListener('cut', this.onCopy)
  }

  getStringAsync(options: unknown) {
    return web.getStringAsync(options)
  }

  async setStringAsync(text: string, options: { inputFormat?: string }) {
    const result = await web.setStringAsync(text, options)
    this.changed(options?.inputFormat === 'html' ? ['html', 'plain-text'] : ['plain-text'])
    return result
  }

  hasStringAsync() {
    return web.hasStringAsync()
  }

  getImageAsync(options: unknown) {
    return web.getImageAsync(options)
  }

  async setImageAsync(base64: string, options: unknown) {
    await web.setImageAsync(base64, options)
    this.changed(['image'])
  }

  hasImageAsync() {
    return web.hasImageAsync()
  }
}

// iOS only, as on the device.
class ExpoClipboardIos extends ExpoClipboard {
  async getUrlAsync() {
    const text = (await web.getStringAsync({})) as string
    return isUrl(text) ? text : null
  }

  async setUrlAsync(url: string) {
    await web.setStringAsync(url, {})
    this.changed(['url', 'plain-text'])
  }

  async hasUrlAsync() {
    return isUrl((await web.getStringAsync({})) as string)
  }
}

export default registerWebModule(platform() === 'ios' ? ExpoClipboardIos : ExpoClipboard, 'ExpoClipboard')
