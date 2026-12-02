/**
 * The phone's own pasteboard, apart from the computer's. `expo-clipboard` reads and writes it; the panel shows and
 * edits it, and moves it to and from the computer's clipboard.
 */
export type ClipboardState = {
  text: string | null
  /** Set with the text when the app copies HTML. */
  html: string | null
  /** A data URI. */
  image: { data: string; width: number; height: number } | null
  /** iOS's URL item. */
  url: string | null
  /** Who put the contents there: the app itself, or the user from outside it (the panel, the computer). */
  source: 'app' | 'outside'
  /** iOS: a read of what came from outside the app asks "Allow Paste" first. */
  pastePrompt: boolean
  /** The user allowed the app to paste the current contents. */
  pasteAllowed: boolean
  /** Bumped on every write, as `UIPasteboard.changeCount`, so copying the same text again is a change too. */
  changeCount: number
}

export const INITIAL_CLIPBOARD: ClipboardState = {
  text: null,
  html: null,
  image: null,
  url: null,
  source: 'outside',
  pastePrompt: false,
  pasteAllowed: false,
  changeCount: 0,
}

export type ClipboardContent = Pick<ClipboardState, 'text' | 'html' | 'image' | 'url'>

/** A write replaces the whole pasteboard, as on the devices. */
export function write(state: ClipboardState, content: Partial<ClipboardContent>, source: ClipboardState['source']): Partial<ClipboardState> {
  return {
    text: null,
    html: null,
    image: null,
    url: null,
    ...content,
    source,
    pasteAllowed: source === 'app',
    changeCount: state.changeCount + 1,
  }
}

export type ContentType = 'plain-text' | 'html' | 'image' | 'url'

export function contentTypes(state: ClipboardState): ContentType[] {
  return [
    ...(state.text !== null && state.text !== '' ? (['plain-text'] as const) : []),
    ...(state.html !== null ? (['html'] as const) : []),
    ...(state.image !== null ? (['image'] as const) : []),
    ...(state.url !== null ? (['url'] as const) : []),
  ]
}

export function contentChanged(a: ClipboardState, b: ClipboardState): boolean {
  return a.changeCount !== b.changeCount || a.text !== b.text || a.html !== b.html || a.url !== b.url || a.image?.data !== b.image?.data
}

export function isUrl(text: string | null): boolean {
  if (text === null) {
    return false
  }
  try {
    return /^[a-z][a-z0-9+.-]*:\S+$/i.test(text) && new URL(text).href !== ''
  } catch {
    return false
  }
}

/** A data URI's size in pixels. */
export function imageSize(data: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => reject(new Error('Not an image'))
    image.src = data
  })
}

/** Base64 with or without its `data:` prefix, as a data URI. */
export function toDataUri(base64: string): string {
  if (base64.startsWith('data:')) {
    return base64
  }
  const mime = base64.startsWith('/9j/') ? 'image/jpeg' : base64.startsWith('R0lGOD') ? 'image/gif' : base64.startsWith('UklGR') ? 'image/webp' : 'image/png'
  return `data:${mime};base64,${base64}`
}
