import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, useState, type ForwardedRef } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { getPermission, getState, hardware, platform, plugin, requestPermission, screenSize, showDialog, subscribe, webViewUserAgent } from 'web-sim/runtime'
import { type CameraState, feedsOf, INITIAL_CAMERA } from '../../../camera/state.ts'
import { INITIAL_KEYBOARD, type KeyboardState } from '../../../keyboard/state.ts'
import { INITIAL_LOCALE, type LocaleState } from '../../../locale/state.ts'
import { libraryAlbums, libraryPhoto, libraryPhotos, photoDataUrl } from '../../../photos/appLibrary.ts'
import { photoThumbnail } from '../../../photos/library.ts'

/**
 * `RNCWebView`, the native view under react-native-webview's `WebView`, drawn from a page in a headless Chrome on the
 * dev server (`plugins/webview/host.ts`). The library's own JavaScript runs above it as on the phone; this view is
 * what the platform's native code does: it loads `newSource`, runs the injected JavaScript, and calls back
 * `onLoadingStart`, `onMessage`, `onShouldStartLoadWithRequest` and the rest with the `nativeEvent`s the platform's
 * WebView sends. The page arrives as JPEG frames, drawn on a canvas; touches, the wheel and keys go back to it.
 */

const PATH = '/__web-sim/webview'

type Source = {
  uri?: string
  method?: string
  body?: string
  headers?: { name: string; value: string }[]
  html?: string
  baseUrl?: string
}

type NativeEvent = Record<string, unknown>
type Handler = ((event: SyntheticEvent) => void) | undefined
type SyntheticEvent = {
  nativeEvent: NativeEvent
  persist: () => void
  preventDefault: () => void
  isDefaultPrevented: () => boolean
  isPropagationStopped: () => boolean
  stopPropagation: () => void
  target: unknown
  currentTarget: unknown
  type: string
}

type NativeProps = {
  style?: unknown
  newSource?: Source
  source?: unknown
  userAgent?: string
  applicationNameForUserAgent?: string
  injectedJavaScript?: string
  injectedJavaScriptBeforeContentLoaded?: string
  injectedJavaScriptForMainFrameOnly?: boolean
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly?: boolean
  injectedJavaScriptObject?: string
  javaScriptEnabled?: boolean
  incognito?: boolean
  hasOnOpenWindowEvent?: boolean
  setSupportMultipleWindows?: boolean
  scrollEnabled?: boolean
  onLoadingStart?: Handler
  onLoadingFinish?: Handler
  onLoadingError?: Handler
  onLoadingProgress?: Handler
  onHttpError?: Handler
  onMessage?: Handler
  onOpenWindow?: Handler
  onShouldStartLoadWithRequest?: Handler
  onContentProcessDidTerminate?: Handler
  onRenderProcessGone?: Handler
  [prop: string]: unknown
}

type ServerMessage =
  | { type: 'event'; name: string; event: NativeEvent }
  | { type: 'shouldStart'; lock: number; event: NativeEvent }
  | { type: 'dialog'; id: number; kind: 'alert' | 'confirm' | 'prompt'; message: string; defaultValue: string; url: string }
  | { type: 'openURL'; url: string }
  | { type: 'fatal'; message: string }
  | { type: 'field'; field: Record<string, unknown> | null; textBefore?: string }
  | { type: 'fieldText'; textBefore: string }
  | { type: 'select'; id: number; options: { label: string; disabled: boolean }[]; selectedIndex: number }
  | { type: 'files'; id: number; accept: string; capture: boolean; multiple: boolean }
  | { type: 'valueInput'; id: number; inputType: string; value: string; min: string; max: string }

const keyboard = plugin<KeyboardState>('keyboard', INITIAL_KEYBOARD)
const locale = plugin<LocaleState>('locale', INITIAL_LOCALE)

type Instance = { command: (name: string, args: unknown[]) => void }

/** The navigations waiting for the app's answer, by lock; `NativeRNCWebViewModule.ts` answers them. */
function locks(): Map<number, (allow: boolean) => void> {
  const appWindow = window as Window & { __webSimWebViewLocks?: Map<number, (allow: boolean) => void> }
  appWindow.__webSimWebViewLocks ??= new Map()
  return appWindow.__webSimWebViewLocks
}

function syntheticEvent(type: string, nativeEvent: NativeEvent, target: unknown): SyntheticEvent {
  let prevented = false
  let stopped = false
  return {
    nativeEvent,
    persist: () => undefined,
    preventDefault: () => {
      prevented = true
    },
    isDefaultPrevented: () => prevented,
    stopPropagation: () => {
      stopped = true
    },
    isPropagationStopped: () => stopped,
    target,
    currentTarget: target,
    type,
  }
}

/** The page's settings from the view's props and the simulated device. */
function pageProps(props: NativeProps) {
  const state = getState()
  const { device, appAppearance } = state
  const { languages, timeZone } = locale.get()
  const base = props.userAgent ?? webViewUserAgent(device)
  return {
    platform: device.platform,
    source: props.newSource ?? null,
    userAgent: props.userAgent === undefined && props.applicationNameForUserAgent ? `${base} ${props.applicationNameForUserAgent}` : base,
    injectedJavaScript: props.injectedJavaScript,
    injectedJavaScriptBeforeContentLoaded: props.injectedJavaScriptBeforeContentLoaded,
    injectedJavaScriptForMainFrameOnly: props.injectedJavaScriptForMainFrameOnly ?? true,
    injectedJavaScriptBeforeContentLoadedForMainFrameOnly: props.injectedJavaScriptBeforeContentLoadedForMainFrameOnly ?? true,
    injectedJavaScriptObject: props.injectedJavaScriptObject,
    javaScriptEnabled: props.javaScriptEnabled ?? true,
    incognito: props.incognito ?? false,
    hasOnOpenWindowEvent: props.hasOnOpenWindowEvent ?? false,
    setSupportMultipleWindows: props.setSupportMultipleWindows ?? true,
    appearance: appAppearance,
    languages,
    timeZone,
    screen: screenSize(state),
    model: hardware(device).modelName,
    totalMemory: hardware(device).totalMemory,
    osVersion: device.osVersion,
  }
}

/** Keys the computer's keyboard sends with no text of their own, by Windows virtual key code, as CDP wants them. */
const KEY_CODES: Record<string, number> = {
  Backspace: 8,
  Tab: 9,
  Enter: 13,
  Escape: 27,
  ' ': 32,
  PageUp: 33,
  PageDown: 34,
  End: 35,
  Home: 36,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Delete: 46,
}

function keyCode(event: KeyboardEvent): number {
  if (KEY_CODES[event.key] !== undefined) {
    return KEY_CODES[event.key]
  }
  if (event.key.length === 1) {
    const upper = event.key.toUpperCase()
    if (/[A-Z0-9]/.test(upper)) {
      return upper.charCodeAt(0)
    }
  }
  return event.keyCode
}

function modifiers(event: KeyboardEvent | MouseEvent): number {
  return (event.altKey ? 1 : 0) | (event.ctrlKey ? 2 : 0) | (event.metaKey ? 4 : 0) | (event.shiftKey ? 8 : 0)
}

function RNCWebViewImpl(props: NativeProps, ref: ForwardedRef<Instance>) {
  const box = useRef<HTMLElement | null>(null)
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const socket = useRef<WebSocket | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [fatal, setFatal] = useState<string | null>(null)

  const send = (message: object) => {
    const open = socket.current
    if (open !== null && open.readyState === WebSocket.OPEN) {
      open.send(JSON.stringify(message))
    }
  }

  useImperativeHandle(ref, () => ({ command: (name, args) => send({ type: 'command', name, args }) }), [])

  useEffect(() => {
    const element = box.current
    const surface = canvas.current
    if (element === null || surface === null) {
      return
    }
    const context = surface.getContext('2d')
    const viewport = () => {
      const { width, height } = element.getBoundingClientRect()
      const pixelRatio = getState().device.pixelRatio
      // Frames as sharp as the computer's screen shows them, never sharper than the phone's. The shell's zoom on the
      // device reaches this frame's devicePixelRatio, so a zoomed-in phone gets more pixels.
      const frameScale = Math.min(pixelRatio, window.devicePixelRatio || 1)
      return { width, height, pixelRatio, frameScale }
    }
    let size = viewport()
    let visible = true
    const resizeCanvas = () => {
      // Resizing a canvas clears it and its settings: the frame is drawn again by the next one the page sends.
      surface.width = Math.max(1, Math.round(size.width * size.frameScale))
      surface.height = Math.max(1, Math.round(size.height * size.frameScale))
    }
    resizeCanvas()
    const resample = () => {
      if (context !== null) {
        context.imageSmoothingEnabled = true
        context.imageSmoothingQuality = 'high'
      }
    }
    resample()

    const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
    const ws = new WebSocket(`${protocol}//${location.host}${PATH}`)
    ws.binaryType = 'blob'
    socket.current = ws
    let closed = false
    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'open', props: pageProps(latest.current), viewport: size, visible }))
    }
    ws.onmessage = (message) => {
      if (message.data instanceof Blob) {
        void createImageBitmap(message.data)
          .then((bitmap) => {
            if (!closed && context !== null) {
              context.drawImage(bitmap, 0, 0, surface.width, surface.height)
            }
            bitmap.close()
          })
          .catch(() => undefined)
          .finally(() => {
            if (!closed && ws.readyState === WebSocket.OPEN) {
              ws.send('{"type":"ack"}')
            }
          })
        return
      }
      let data: ServerMessage
      try {
        data = JSON.parse(String(message.data)) as ServerMessage
      } catch {
        return
      }
      receive(data)
    }

    const receive = (data: ServerMessage) => {
      const current = latest.current
      switch (data.type) {
        case 'event': {
          const handler = current[`on${data.name}`] as Handler
          handler?.(syntheticEvent(data.name, data.event, element))
          return
        }
        case 'shouldStart': {
          const handler = current.onShouldStartLoadWithRequest
          if (handler === undefined) {
            ws.send(JSON.stringify({ type: 'decision', lock: data.lock, allow: true }))
            return
          }
          locks().set(data.lock, (allow) => ws.send(JSON.stringify({ type: 'decision', lock: data.lock, allow })))
          handler(syntheticEvent('ShouldStartLoadWithRequest', data.event, element))
          return
        }
        case 'dialog':
          void pageDialog(data).then((result) => ws.send(JSON.stringify({ type: 'dialog', id: data.id, ...result })))
          return
        case 'openURL':
          void Linking.openURL(data.url).catch(() => undefined)
          return
        case 'fatal':
          setFatal(data.message)
          return
        case 'field':
          pageField = data.field === null ? null : { ...data.field, appearance: 'default' }
          announceField(data.textBefore ?? '')
          return
        case 'fieldText':
          if (pageField !== null && document.activeElement === surface) {
            keyboard.emit('text', { textBefore: data.textBefore })
          }
          return
        case 'select':
          void pickOption(data).then((index) => send({ type: 'select', id: data.id, index }))
          return
        case 'valueInput':
          void askValue(data).then((value) => value !== null && send({ type: 'value', id: data.id, value }))
          return
        case 'files':
          void pickFiles(data).then((files) => send({ type: 'files', id: data.id, files }))
          return
      }
    }

    // A text field in the page is the app's focused field while the WebView has the focus: the drawn keyboard shows
    // for it, and its keys type into the page.
    let pageField: Record<string, unknown> | null = null
    let lastTextBefore = ''
    const announceField = (textBefore: string) => {
      lastTextBefore = textBefore
      if (document.activeElement !== surface) {
        return
      }
      if (pageField === null) {
        keyboard.emit('blur')
      } else {
        keyboard.emit('focus', { config: pageField, textBefore })
      }
    }
    const onFocus = () => {
      if (pageField !== null) {
        announceField(lastTextBefore)
      }
    }
    const onBlur = () => {
      if (pageField !== null) {
        // The page's field loses the focus with the WebView, as a native WebView resigns its first responder.
        pageField = null
        send({ type: 'blurField' })
        setTimeout(() => {
          if (document.activeElement === surface || document.activeElement === document.body || document.activeElement === null) {
            keyboard.emit('blur')
          }
        }, 0)
      }
    }
    const ownsKeyboard = () => pageField !== null && document.activeElement === surface
    const keyboardListeners = [
      keyboard.on('edit', (edit) => {
        if (ownsKeyboard()) {
          send({ type: 'edit', edit })
        }
      }),
      keyboard.on('dismiss', () => {
        if (ownsKeyboard()) {
          surface.blur()
        }
      }),
      keyboard.on('sync', () => {
        if (ownsKeyboard()) {
          announceField(lastTextBefore)
        }
      }),
    ]
    // The keyboard covers the bottom of the WebView: the page scrolls its field up clear of it, as WKWebView does.
    let inset = 0
    const stopWatchingKeyboard = keyboard.watch((state) => {
      const rect = element.getBoundingClientRect()
      const next = state.frame === null ? 0 : Math.max(0, Math.round(rect.bottom - state.frame.screenY))
      if (next !== inset) {
        inset = next
        if (ownsKeyboard()) {
          send({ type: 'keyboardInset', inset })
        }
      }
    })

    const resize = () => {
      const next = viewport()
      if (next.width === size.width && next.height === size.height && next.frameScale === size.frameScale) {
        return
      }
      size = next
      resizeCanvas()
      resample()
      send({ type: 'viewport', viewport: size })
    }
    const resizes = new ResizeObserver(resize)
    resizes.observe(element)
    // Zooming the device changes the frame's pixel ratio and not its size, which ResizeObserver doesn't see.
    let resolution: MediaQueryList | null = null
    const watchResolution = () => {
      resolution?.removeEventListener('change', onResolution)
      resolution = matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`)
      resolution.addEventListener('change', onResolution)
    }
    const onResolution = () => {
      watchResolution()
      resize()
    }
    watchResolution()
    // Off the screen (another tab, a screen pushed over it), the page stops sending frames.
    const intersections = new IntersectionObserver((entries) => {
      const next = entries.some((entry) => entry.isIntersecting)
      if (next !== visible) {
        visible = next
        send({ type: 'visible', visible })
      }
    })
    intersections.observe(element)
    const resendProps = () => send({ type: 'props', props: pageProps(latest.current) })
    const unsubscribeState = subscribe(resendProps)
    const unsubscribeLocale = locale.subscribe(resendProps)
    const unsubscribe = () => {
      unsubscribeState()
      unsubscribeLocale()
    }

    // A finger on the WebView is the page's: it scrolls the page, not a list the WebView sits in.
    let pressed = false
    const point = (event: PointerEvent | WheelEvent) => {
      const rect = surface.getBoundingClientRect()
      return { x: event.clientX - rect.left, y: event.clientY - rect.top }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) {
        return
      }
      pressed = true
      surface.setPointerCapture(event.pointerId)
      surface.focus({ preventScroll: true })
      event.stopPropagation()
      send({ type: 'touch', kind: 'touchStart', ...point(event) })
    }
    const onPointerMove = (event: PointerEvent) => {
      if (pressed && event.isPrimary) {
        send({ type: 'touch', kind: 'touchMove', ...point(event) })
      }
    }
    const onPointerUp = (event: PointerEvent) => {
      if (pressed && event.isPrimary) {
        pressed = false
        send({ type: 'touch', kind: event.type === 'pointercancel' ? 'touchCancel' : 'touchEnd', ...point(event) })
      }
    }
    const stop = (event: Event) => event.stopPropagation()
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      event.stopPropagation()
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.height : 1
      send({ type: 'wheel', ...point(event), deltaX: event.deltaX * scale, deltaY: event.deltaY * scale })
    }
    // The computer's keyboard types into the page while the WebView has the focus; the browser keeps its shortcuts.
    const onKey = (event: KeyboardEvent) => {
      if (event.type === 'keydown' && event.isTrusted && pageField !== null && !event.metaKey && !event.ctrlKey) {
        keyboard.emit('physical-key', { key: event.key })
      }
      if (event.metaKey && ['c', 'v', 'x', 'r', 'l', 't', 'w', 'q'].includes(event.key.toLowerCase())) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      const text = event.type === 'keydown' && !event.metaKey && !event.ctrlKey ? (event.key === 'Enter' ? '\r' : event.key.length === 1 ? event.key : '') : ''
      send({ type: 'key', kind: event.type === 'keydown' ? 'keyDown' : 'keyUp', key: event.key, code: event.code, keyCode: keyCode(event), text, modifiers: modifiers(event) })
    }
    const onPaste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData('text/plain') ?? ''
      event.preventDefault()
      if (text !== '') {
        send({ type: 'insertText', text })
      }
    }
    surface.addEventListener('pointerdown', onPointerDown)
    surface.addEventListener('pointermove', onPointerMove)
    surface.addEventListener('pointerup', onPointerUp)
    surface.addEventListener('pointercancel', onPointerUp)
    surface.addEventListener('mousedown', stop)
    surface.addEventListener('touchstart', stop)
    surface.addEventListener('wheel', onWheel, { passive: false })
    surface.addEventListener('keydown', onKey)
    surface.addEventListener('keyup', onKey)
    surface.addEventListener('paste', onPaste)
    surface.addEventListener('focus', onFocus)
    surface.addEventListener('blur', onBlur)

    return () => {
      closed = true
      socket.current = null
      ws.close()
      resizes.disconnect()
      resolution?.removeEventListener('change', onResolution)
      intersections.disconnect()
      unsubscribe()
      surface.removeEventListener('pointerdown', onPointerDown)
      surface.removeEventListener('pointermove', onPointerMove)
      surface.removeEventListener('pointerup', onPointerUp)
      surface.removeEventListener('pointercancel', onPointerUp)
      surface.removeEventListener('mousedown', stop)
      surface.removeEventListener('touchstart', stop)
      surface.removeEventListener('wheel', onWheel)
      surface.removeEventListener('keydown', onKey)
      surface.removeEventListener('keyup', onKey)
      surface.removeEventListener('paste', onPaste)
      surface.removeEventListener('focus', onFocus)
      surface.removeEventListener('blur', onBlur)
      keyboardListeners.forEach((remove) => remove())
      stopWatchingKeyboard()
      if (ownsKeyboard()) {
        keyboard.emit('blur')
      }
    }
  }, [])

  // The library makes a new `newSource` object each render; the page reloads only when what it says changes.
  const settings = JSON.stringify(pageProps(props))
  useEffect(() => {
    send({ type: 'props', props: JSON.parse(settings) })
  }, [settings])

  return (
    <View ref={box as never} style={[props.style as never, styles.box]} {...({ dataSet: { webSimWebview: '' } } as object)}>
      {createElement('canvas', {
        ref: canvas,
        tabIndex: 0,
        'aria-label': 'Web content',
        style: { position: 'absolute', inset: 0, width: '100%', height: '100%', outline: 'none', touchAction: 'none' },
      })}
      {fatal !== null ? (
        <View style={styles.fatal}>
          <Text style={styles.fatalText}>{fatal}</Text>
        </View>
      ) : null}
    </View>
  )
}

/** A page's `alert`, `confirm` and `prompt`, as the platform's WebView shows them: a system alert. */
async function pageDialog(dialog: Extract<ServerMessage, { type: 'dialog' }>): Promise<{ accept: boolean; text?: string }> {
  const ios = getState().device.platform === 'ios'
  let host = ''
  try {
    host = new URL(dialog.url).host
  } catch {
    // A data URL or about:blank.
  }
  // iOS's WebView leaves the title to the app, which react-native-webview leaves empty; Android names the page.
  const title = ios ? '' : host !== '' ? `The page at ${dialog.url} says:` : ''
  const buttons = dialog.kind === 'alert' ? [{ text: 'OK' }] : [{ text: 'Cancel', style: 'cancel' as const }, { text: 'OK' }]
  const result = await showDialog({
    kind: 'alert',
    title,
    message: dialog.message,
    buttons,
    ...(dialog.kind === 'prompt' ? { input: { defaultValue: dialog.defaultValue } } : {}),
  })
  if (dialog.kind === 'alert') {
    return { accept: true }
  }
  return result.button === 1 ? { accept: true, text: result.text } : { accept: false }
}

/**
 * A `<select>`'s menu: the platform's picker, as the WebView shows it. An action sheet of its options stands in for
 * iOS's picker wheel and Android's list dialog. Returns the option picked, or -1.
 */
async function pickOption(select: Extract<ServerMessage, { type: 'select' }>): Promise<number> {
  const options = select.options.map((option, index) => ({ option, index })).filter(({ option }) => !option.disabled)
  const ios = platform() === 'ios'
  const result = await showDialog({
    kind: 'action-sheet',
    buttons: [
      ...options.map(({ option, index }) => ({ text: index === select.selectedIndex ? (ios ? `✓ ${option.label}` : `● ${option.label}`) : option.label })),
      { text: 'Cancel', style: 'cancel' as const },
    ],
  })
  return options[result.button]?.index ?? -1
}

/** How each input wants its value written, for the prompt that stands in for its picker. */
const VALUE_FORMATS: Record<string, string> = {
  date: 'YYYY-MM-DD',
  time: 'HH:MM',
  'datetime-local': 'YYYY-MM-DDTHH:MM',
  month: 'YYYY-MM',
  week: 'YYYY-Www',
  color: '#rrggbb',
}

/**
 * A date, time or colour input. The phone shows a wheel, calendar or colour picker; web-sim draws none of them yet, so
 * an alert asks for the value as text, in the format the input takes. Returns null when cancelled.
 */
async function askValue(input: Extract<ServerMessage, { type: 'valueInput' }>): Promise<string | null> {
  const format = VALUE_FORMATS[input.inputType] ?? ''
  const range = input.min !== '' || input.max !== '' ? ` from ${input.min || 'any'} to ${input.max || 'any'}` : ''
  const result = await showDialog({
    kind: 'alert',
    title: input.inputType === 'color' ? 'Colour' : 'Date and time',
    message: `${format}${range}`,
    buttons: [{ text: 'Cancel', style: 'cancel' }, { text: 'Done' }],
    input: { defaultValue: input.value, placeholder: format },
  })
  return result.button === 1 ? (result.text ?? '') : null
}

type PickedFile = { name: string; dataUrl: string }

/**
 * An `<input type="file">`: iOS offers the photo library, the camera, or Files; Android opens its photo picker. A
 * `capture` input goes straight to the camera. Only photos are offered: web-sim has no files to pick from.
 */
async function pickFiles(input: Extract<ServerMessage, { type: 'files' }>): Promise<PickedFile[]> {
  const accept = input.accept.toLowerCase()
  const images = accept === '' || accept.split(',').some((type) => /^\s*(image\/|\.(jpe?g|png|heic|gif|webp)\s*$)/.test(type))
  if (!images) {
    await showDialog({ kind: 'alert', title: 'No files to choose', message: `web-sim can give a WebView only photos, and this input accepts ${input.accept}.`, buttons: [{ text: 'OK' }] })
    return []
  }
  if (input.capture) {
    return takePhoto()
  }
  if (platform() === 'ios') {
    const result = await showDialog({
      kind: 'action-sheet',
      buttons: [{ text: 'Photo Library' }, { text: 'Take Photo' }, { text: 'Cancel', style: 'cancel' }],
    })
    if (result.button === 1) {
      return takePhoto()
    }
    if (result.button !== 0) {
      return []
    }
  }
  const result = await showDialog({
    kind: 'photo-picker',
    multiple: input.multiple,
    limit: input.multiple ? 0 : 1,
    mediaTypes: ['images'],
    photos: await Promise.all(libraryPhotos().map(async (photo) => ({ id: photo.id, filename: photo.filename, favorite: photo.favorite, thumbnail: await photoThumbnail(photo) }))),
    albums: libraryAlbums().map(({ id, title, assetIds }) => ({ id, title, assetIds })),
  })
  if (result.button !== 1 || !result.selected?.length) {
    return []
  }
  const photos = result.selected.map((id) => libraryPhoto(id)).filter((photo) => photo !== null)
  return Promise.all(
    photos.map(async (photo) => {
      const { uri } = await photoDataUrl(photo, { quality: 0.9 })
      // iOS hands the page a JPEG, renamed as Safari does; Android keeps the library's name.
      return { name: platform() === 'ios' ? 'image.jpg' : photo.filename.replace(/\.\w+$/, '.jpg'), dataUrl: uri }
    }),
  )
}

async function takePhoto(): Promise<PickedFile[]> {
  if (getPermission('camera').status !== 'granted' && !(await requestPermission('camera')).granted) {
    return []
  }
  const result = await showDialog({ kind: 'camera', facing: 'back', feeds: feedsOf(plugin<CameraState>('camera', INITIAL_CAMERA).get()) })
  if (result.button !== 1 || result.photo === undefined) {
    return []
  }
  return [{ name: 'image.jpg', dataUrl: result.photo.uri }]
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden' },
  fatal: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#ffffff' },
  fatalText: { fontSize: 14, textAlign: 'center', color: '#333333' },
})

const RNCWebView = forwardRef(RNCWebViewImpl)

/** The native view's commands, as its codegen spec names them. */
const command =
  (name: string) =>
  (instance: Instance | null, ...args: unknown[]) =>
    instance?.command(name, args)

export const Commands = {
  goBack: command('goBack'),
  goForward: command('goForward'),
  reload: command('reload'),
  stopLoading: command('stopLoading'),
  injectJavaScript: command('injectJavaScript'),
  requestFocus: command('requestFocus'),
  postMessage: command('postMessage'),
  loadUrl: command('loadUrl'),
  clearFormData: command('clearFormData'),
  clearCache: command('clearCache'),
  clearHistory: command('clearHistory'),
}

export default RNCWebView
