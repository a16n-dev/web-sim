import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, useState, type ForwardedRef } from 'react'
import { Linking, StyleSheet, Text, View } from 'react-native'
import { getState, showDialog, subscribe, webViewUserAgent } from 'web-sim/runtime'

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
  const { device, appAppearance } = getState()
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
      // Frames as sharp as the computer's screen shows them, never sharper than the phone's.
      const frameScale = Math.min(pixelRatio, window.devicePixelRatio || 1)
      return { width, height, pixelRatio, frameScale }
    }
    let size = viewport()
    let visible = true
    const resizeCanvas = () => {
      surface.width = Math.max(1, Math.round(size.width * size.frameScale))
      surface.height = Math.max(1, Math.round(size.height * size.frameScale))
    }
    resizeCanvas()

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
      }
    }

    const resizes = new ResizeObserver(() => {
      const next = viewport()
      if (next.width === size.width && next.height === size.height && next.frameScale === size.frameScale) {
        return
      }
      size = next
      resizeCanvas()
      send({ type: 'viewport', viewport: size })
    })
    resizes.observe(element)
    // Off the screen (another tab, a screen pushed over it), the page stops sending frames.
    const intersections = new IntersectionObserver((entries) => {
      const next = entries.some((entry) => entry.isIntersecting)
      if (next !== visible) {
        visible = next
        send({ type: 'visible', visible })
      }
    })
    intersections.observe(element)
    const unsubscribe = subscribe(() => send({ type: 'props', props: pageProps(latest.current) }))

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

    return () => {
      closed = true
      socket.current = null
      ws.close()
      resizes.disconnect()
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
