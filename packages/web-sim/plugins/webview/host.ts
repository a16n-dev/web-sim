import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import type { IncomingMessage } from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import type { Duplex } from 'node:stream'
import type { Browser, BrowserContext, CDPSession, Dialog, Page } from 'playwright-core'
import type { Plugin } from 'vite'
import { type RawData, type WebSocket, WebSocketServer } from 'ws'

/**
 * react-native-webview, drawn from a page in a headless Chrome. Each WebView in the app opens a socket here; the
 * server opens a page for it, sized and dressed as the phone's WebView (its size, pixel ratio, touch, user agent,
 * appearance), and sends the page's frames back as JPEGs from the DevTools screencast. The app sends back touches,
 * the wheel and keys, and the props and commands of the native view. Because the page runs at its own origin in a
 * real browser, nothing stops it being shown (no `X-Frame-Options`), and the DevTools protocol does what a native
 * WebView lets its app do: script injected before and after the page's own, the `ReactNativeWebView.postMessage`
 * bridge, every navigation asked of the app before it starts, the page's dialogs drawn by the system.
 *
 * The browser half is `overrides/react-native-webview/RNCWebViewNativeComponent.tsx`. See `docs/webview.md`.
 */
/** How long the page has to be still before its lossless frame is sent. */
const STILL_AFTER_MS = 150

export const WEBVIEW_PATH = '/__web-sim/webview'

/** The binding the page's `ReactNativeWebView.postMessage` and the bootstrap script call. */
const BINDING = '__webSimWebView'
/** How long a navigation waits for the app's answer to `onShouldStartLoadWithRequest` before it goes ahead. */
const DECISION_TIMEOUT_MS = 5000
/** How long Chrome stays open after the last WebView closes. */
const IDLE_CLOSE_MS = 60_000

type Platform = 'ios' | 'android'

/** `newSource`, as the library hands it to the native view: headers as a list. */
export type WebViewSource = {
  uri?: string
  method?: string
  body?: string
  headers?: { name: string; value: string }[]
  html?: string
  baseUrl?: string
}

/** The native view's props that the page depends on. */
export type WebViewProps = {
  platform: Platform
  source: WebViewSource | null
  userAgent: string
  injectedJavaScript?: string
  injectedJavaScriptBeforeContentLoaded?: string
  injectedJavaScriptForMainFrameOnly: boolean
  injectedJavaScriptBeforeContentLoadedForMainFrameOnly: boolean
  injectedJavaScriptObject?: string
  javaScriptEnabled: boolean
  incognito: boolean
  hasOnOpenWindowEvent: boolean
  setSupportMultipleWindows: boolean
  appearance: 'light' | 'dark'
  /** The phone's preferred languages and time zone, from the locale plugin. */
  languages: string[]
  timeZone: string
  /** The phone's screen, in points, in the current orientation. */
  screen: { width: number; height: number }
  /** For Android's client hints: the model and Android version. */
  model: string
  osVersion: string
  /** The phone's memory, in bytes, from its hardware. */
  totalMemory: number
}

export type Viewport = { width: number; height: number; pixelRatio: number; frameScale: number }

/** Messages from the app's WebView. */
export type ClientMessage =
  | { type: 'open'; props: WebViewProps; viewport: Viewport; visible: boolean }
  | { type: 'props'; props: WebViewProps }
  | { type: 'viewport'; viewport: Viewport }
  | { type: 'visible'; visible: boolean }
  | { type: 'ack' }
  | { type: 'touch'; kind: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel'; x: number; y: number }
  | { type: 'wheel'; x: number; y: number; deltaX: number; deltaY: number }
  | { type: 'key'; kind: 'keyDown' | 'keyUp'; key: string; code: string; keyCode: number; text: string; modifiers: number }
  | { type: 'insertText'; text: string }
  | { type: 'command'; name: string; args: unknown[] }
  | { type: 'decision'; lock: number; allow: boolean }
  | { type: 'dialog'; id: number; accept: boolean; text?: string }
  | { type: 'edit'; edit: KeyboardEdit }
  | { type: 'blurField' }
  | { type: 'keyboardInset'; inset: number }
  | { type: 'select'; id: number; index: number }
  | { type: 'value'; id: number; value: string }
  | { type: 'files'; id: number; files: { name: string; dataUrl: string }[] }

/** What the drawn keyboard's keys do to the focused field, as the keyboard plugin sends them. */
export type KeyboardEdit = { type: 'insert'; text: string } | { type: 'delete' } | { type: 'replace'; length: number; text: string } | { type: 'return' }

/** A page field, as the keyboard plugin reads an app's field (`plugins/keyboard/fields.ts`). */
export type PageField = {
  keyboardType: string
  returnKeyType: string
  autoCapitalize: string
  suggestions: boolean
  multiline: boolean
}

/** The `nativeEvent` of the native view's navigation events. */
export type NavigationState = { url: string; title: string; loading: boolean; canGoBack: boolean; canGoForward: boolean }

/** Messages to the app's WebView, besides frames, which are binary. */
export type ServerMessage =
  | { type: 'event'; name: string; event: Record<string, unknown> }
  | { type: 'shouldStart'; lock: number; event: Record<string, unknown> }
  | { type: 'dialog'; id: number; kind: 'alert' | 'confirm' | 'prompt'; message: string; defaultValue: string; url: string }
  | { type: 'openURL'; url: string }
  | { type: 'fatal'; message: string }
  | { type: 'field'; field: PageField | null; textBefore: string }
  | { type: 'fieldText'; textBefore: string }
  | { type: 'select'; id: number; options: { label: string; disabled: boolean }[]; selectedIndex: number }
  | { type: 'files'; id: number; accept: string; capture: boolean; multiple: boolean }
  | { type: 'valueInput'; id: number; inputType: string; value: string; min: string; max: string }

/** The browser the WebViews' pages run in: one per dev server, opened with the first WebView. */
class Chrome {
  private persistent: Promise<BrowserContext> | null = null
  private incognito: Promise<Browser> | null = null
  private open = 0
  private idle: ReturnType<typeof setTimeout> | null = null
  readonly profileDir: string

  constructor(profileDir: string) {
    this.profileDir = profileDir
  }

  /**
   * A page in the WebViews' shared context, whose cookies and storage persist as the phone's WebView data does; or,
   * for an `incognito` WebView, in a context of its own that keeps nothing.
   */
  async newPage(incognito: boolean): Promise<{ page: Page; close: () => Promise<void> }> {
    this.open++
    if (this.idle !== null) {
      clearTimeout(this.idle)
      this.idle = null
    }
    try {
      if (incognito) {
        this.incognito ??= launch((chromium, options) => chromium.launch(options))
        const context = await (await this.incognito).newContext({ viewport: null })
        const page = await context.newPage()
        return { page, close: () => this.release(() => context.close()) }
      }
      this.persistent ??= launch(async (chromium, options) => {
        const context = await chromium.launchPersistentContext(this.profileDir, options)
        // The window Chrome opens with.
        for (const page of context.pages()) {
          await page.close()
        }
        return context
      })
      const page = await (await this.persistent).newPage()
      return { page, close: () => this.release(() => page.close()) }
    } catch (error) {
      this.persistent = null
      this.incognito = null
      this.open--
      throw error
    }
  }

  private async release(close: () => Promise<void>) {
    await close().catch(() => undefined)
    this.open--
    if (this.open === 0) {
      this.idle = setTimeout(() => void this.shutDown(), IDLE_CLOSE_MS)
    }
  }

  async shutDown() {
    const persistent = this.persistent
    const incognito = this.incognito
    this.persistent = null
    this.incognito = null
    await (await persistent?.catch(() => null))?.close().catch(() => undefined)
    await (await incognito?.catch(() => null))?.close().catch(() => undefined)
  }
}

type Chromium = (typeof import('playwright-core'))['chromium']
type LaunchOptions = { headless: boolean; viewport: null; channel?: string; args: string[]; ignoreDefaultArgs: string[] }

/**
 * Chrome, as installed on the computer (the shell runs in it), else Playwright's Chromium if that is installed.
 * Headless, Playwright already hides scrollbars and mutes audio.
 */
async function launch<T>(open: (chromium: Chromium, options: LaunchOptions) => Promise<T>): Promise<T> {
  const require = createRequire(import.meta.url)
  const { chromium } = require('playwright-core') as typeof import('playwright-core')
  // A phone's WebView isn't driven by automation, so its page doesn't see `navigator.webdriver` or Chrome's
  // automation switch. (`--disable-features` is left alone: it would replace Playwright's own list.)
  const options: LaunchOptions = {
    headless: true,
    viewport: null,
    args: ['--disable-blink-features=AutomationControlled'],
    ignoreDefaultArgs: ['--enable-automation'],
  }
  try {
    return await open(chromium, { ...options, channel: 'chrome' })
  } catch (chromeError) {
    try {
      return await open(chromium, options)
    } catch {
      throw new Error(
        `WebViews need Google Chrome on this computer, to run their pages in (${(chromeError as Error).message.split('\n')[0]})`,
      )
    }
  }
}

/** `Accept-Language` and `navigator.languages` for the phone's languages, each followed by its base language. */
function acceptLanguage(languages: string[]): string {
  const tags: string[] = []
  for (const language of languages) {
    for (const tag of [language, language.split('-')[0]]) {
      if (!tags.includes(tag)) {
        tags.push(tag)
      }
    }
  }
  // Chrome adds the weights itself.
  return tags.join(',')
}

/** Android System WebView's client hints, for the version of Chrome its user agent names. */
function androidMetadata(props: WebViewProps) {
  const full = /Chrome\/([\d.]+)/.exec(props.userAgent)?.[1] ?? '131.0.6778.135'
  const major = full.split('.')[0]
  return {
    brands: [
      { brand: 'Android WebView', version: major },
      { brand: 'Chromium', version: major },
      { brand: 'Not_A Brand', version: '24' },
    ],
    fullVersionList: [
      { brand: 'Android WebView', version: full },
      { brand: 'Chromium', version: full },
      { brand: 'Not_A Brand', version: '24.0.0.0' },
    ],
    fullVersion: full,
    platform: 'Android',
    platformVersion: props.osVersion ?? '',
    architecture: '',
    model: props.model ?? '',
    mobile: true,
    bitness: '',
    wow64: false,
  }
}

/** Chrome's network errors as each platform's WebView reports them: iOS's NSURLErrorDomain codes, Android's WebViewClient ones. */
const NET_ERRORS: Record<string, { ios: [number, string]; android: number }> = {
  'net::ERR_NAME_NOT_RESOLVED': { ios: [-1003, 'A server with the specified hostname could not be found.'], android: -2 },
  'net::ERR_NAME_RESOLUTION_FAILED': { ios: [-1003, 'A server with the specified hostname could not be found.'], android: -2 },
  'net::ERR_CONNECTION_REFUSED': { ios: [-1004, 'Could not connect to the server.'], android: -6 },
  'net::ERR_CONNECTION_RESET': { ios: [-1005, 'The network connection was lost.'], android: -6 },
  'net::ERR_CONNECTION_CLOSED': { ios: [-1005, 'The network connection was lost.'], android: -6 },
  'net::ERR_INTERNET_DISCONNECTED': { ios: [-1009, 'The Internet connection appears to be offline.'], android: -2 },
  'net::ERR_TIMED_OUT': { ios: [-1001, 'The request timed out.'], android: -8 },
  'net::ERR_CONNECTION_TIMED_OUT': { ios: [-1001, 'The request timed out.'], android: -8 },
  'net::ERR_TOO_MANY_REDIRECTS': { ios: [-1007, 'too many HTTP redirects'], android: -9 },
  'net::ERR_UNKNOWN_URL_SCHEME': { ios: [-1002, 'unsupported URL'], android: -10 },
}

function netError(platform: Platform, errorText: string): { domain?: string; code: number; description: string } {
  const known = NET_ERRORS[errorText]
  if (errorText.startsWith('net::ERR_CERT_') || errorText.startsWith('net::ERR_SSL_')) {
    return platform === 'ios'
      ? { domain: 'NSURLErrorDomain', code: -1202, description: 'The certificate for this server is invalid.' }
      : { code: -11, description: errorText }
  }
  if (platform === 'ios') {
    const [code, description] = known?.ios ?? [-1, 'unknown error']
    return { domain: 'NSURLErrorDomain', code, description }
  }
  return { code: known?.android ?? -1, description: errorText }
}

/** Chrome's reasons for a navigation, as WKNavigationType names them. */
function navigationType(reason: string | undefined): string {
  switch (reason) {
    case 'anchorClick':
      return 'click'
    case 'formSubmissionGet':
    case 'formSubmissionPost':
      return 'formsubmit'
    case 'reload':
      return 'reload'
    default:
      return 'other'
  }
}

/** Whether a URL is one a WebView loads itself, rather than one handed to the app (`tel:`, `mailto:`, app schemes). */
function isWebUrl(url: string): boolean {
  return /^(https?|about|data|blob|javascript|chrome-error):/i.test(url)
}

/**
 * The script every page and frame runs before its own: the bridge, the injected JavaScript, and the reports the
 * page can't make itself. Injected JavaScript is spliced in as source, not evaluated, so a page's CSP doesn't stop
 * it, as it doesn't on the phone. "Before content loaded" runs at once; the other runs as the first
 * `DOMContentLoaded` listener on iOS (WKWebView's document-end user script), after `load` on Android
 * (`onPageFinished`).
 */
/** The GPU a phone's WebGL names: Apple's on an iPhone, Tensor's Mali on a Pixel, else a Snapdragon's Adreno. */
function phoneGpu(props: WebViewProps): [string, string] {
  if (props.platform === 'ios') {
    return ['Apple Inc.', 'Apple GPU']
  }
  return /pixel/i.test(props.model ?? '') ? ['ARM', 'Mali-G715'] : ['Qualcomm', 'Adreno (TM) 750']
}

/**
 * The page's view of the phone, where Chrome's own differs. Its hardware: the phone's CPU cores, memory (Android's
 * `deviceMemory`, rounded down to a power of two up to 8, as Chromium reports it) and GPU, not the computer's. On iOS,
 * WebKit's JavaScript surface: no `window.chrome`, `navigator.userAgentData`, `connection` or `deviceMemory`, and
 * Apple as the vendor, so a page that picks its code by these finds the iPhone's browser. Android's WebView is
 * Chromium, as Chrome is, and keeps them.
 */
function engineScript(props: WebViewProps): string {
  const ios = props.platform === 'ios'
  const gigabytes = (props.totalMemory ?? 8 * 1024 ** 3) / 1024 ** 3
  const deviceMemory = Math.min(8, 2 ** Math.floor(Math.log2(Math.max(0.25, gigabytes))))
  return `  (() => {
    const report = (target, name, value) => {
      const descriptor = Object.getOwnPropertyDescriptor(target, name);
      if (descriptor !== undefined) Object.defineProperty(target, name, { ...descriptor, get: () => value });
    };
    report(Navigator.prototype, 'hardwareConcurrency', ${ios ? 6 : 8});
    const gpu = ${JSON.stringify(phoneGpu(props))};
    for (const context of [globalThis.WebGLRenderingContext, globalThis.WebGL2RenderingContext]) {
      if (context === undefined) continue;
      const getParameter = context.prototype.getParameter;
      // UNMASKED_VENDOR_WEBGL and UNMASKED_RENDERER_WEBGL, from WEBGL_debug_renderer_info.
      context.prototype.getParameter = function getParameter_(name) {
        return name === 0x9245 ? gpu[0] : name === 0x9246 ? gpu[1] : getParameter.call(this, name);
      };
    }
${
  ios
    ? `    for (const [target, name] of [[window, 'chrome'], [Navigator.prototype, 'userAgentData'], [Navigator.prototype, 'connection'], [Navigator.prototype, 'deviceMemory']]) {
      try { delete target[name]; } catch {}
    }
    report(Navigator.prototype, 'vendor', 'Apple Computer, Inc.');`
    : `    report(Navigator.prototype, 'deviceMemory', ${deviceMemory});`
}
  })();`
}

function bootstrapScript(props: WebViewProps): string {
  const before = props.injectedJavaScriptBeforeContentLoaded
  const after = props.injectedJavaScript
  return `(() => {
${engineScript(props)}
  const post = globalThis[${JSON.stringify(BINDING)}];
  if (typeof post !== 'function' || window.ReactNativeWebView !== undefined) return;
  try { delete globalThis[${JSON.stringify(BINDING)}]; } catch {}
  const send = (message) => post(JSON.stringify(message));
  const isTop = window === window.top;
  const objectJson = ${JSON.stringify(props.injectedJavaScriptObject ?? 'null')};
  Object.defineProperty(window, 'ReactNativeWebView', {
    value: Object.freeze({
      postMessage: (data) => send({ type: 'message', data: String(data), top: isTop }),
      injectedObjectJson: () => objectJson,
    }),
    configurable: false,
  });
  // A link to a scheme the browser can't open (tel:, mailto:, the app's own) goes to the app, as on the phone.
  document.addEventListener('click', (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (link === null || event.defaultPrevented) return;
    const url = link.href;
    if (!/^(https?|about|data|blob|javascript):/i.test(url)) {
      event.preventDefault();
      send({ type: 'external', url, top: isTop });
    }
  });
  // The page's text fields, for the drawn keyboard: which keyboard each asks for, as the keyboard plugin reads an
  // app's field, and the text before the caret, for its suggestions and capitals.
  const TEXT_TYPES = ['text', 'search', 'email', 'tel', 'url', 'number', 'password'];
  const fieldOf = (element) => {
    if (element === null) return null;
    if (element.tagName === 'TEXTAREA' || (element.tagName === 'INPUT' && TEXT_TYPES.includes(element.type))) return element.readOnly || element.disabled ? null : element;
    return element.isContentEditable ? element : null;
  };
  const textBefore = (field) => {
    if (field.isContentEditable) {
      const selection = getSelection();
      if (selection === null || selection.rangeCount === 0) return '';
      const range = selection.getRangeAt(0).cloneRange();
      range.selectNodeContents(field);
      range.setEnd(selection.getRangeAt(0).startContainer, selection.getRangeAt(0).startOffset);
      return range.toString();
    }
    let caret = null;
    try { caret = field.selectionStart; } catch {}
    return field.value.slice(0, caret ?? field.value.length);
  };
  const describe = (field) => {
    const mode = field.getAttribute('inputmode') ?? (field.tagName === 'INPUT' ? field.type : '');
    const keyboardType = { email: 'email', url: 'url', decimal: 'decimal', numeric: 'number', number: 'number', tel: 'phone' }[mode] ?? 'default';
    const hint = field.getAttribute('enterkeyhint');
    const returnKeyType = ['search', 'go', 'send', 'done', 'next'].includes(hint) ? hint : field.type === 'search' ? 'search' : 'default';
    const capitalize = field.getAttribute('autocapitalize');
    const autoCapitalize = capitalize === 'none' || capitalize === 'off' ? 'none' : ['words', 'characters'].includes(capitalize) ? capitalize : capitalize === 'sentences' || capitalize === 'on' || keyboardType === 'default' ? 'sentences' : 'none';
    const suggestions = keyboardType === 'default' && field.type !== 'password' && field.getAttribute('autocorrect') !== 'off';
    return { keyboardType, returnKeyType, autoCapitalize, suggestions, multiline: field.tagName === 'TEXTAREA' || field.isContentEditable };
  };
  let focused = null;
  const reportFocus = () => {
    const field = fieldOf(document.activeElement);
    if (field === focused) return;
    focused = field;
    send(field === null ? { type: 'field', field: null } : { type: 'field', field: describe(field), textBefore: textBefore(field) });
  };
  document.addEventListener('focusin', reportFocus, true);
  document.addEventListener('focusout', () => setTimeout(reportFocus, 0), true);
  const reportText = () => { if (focused !== null && fieldOf(document.activeElement) === focused) send({ type: 'fieldText', textBefore: textBefore(focused) }); };
  document.addEventListener('input', reportText, true);
  document.addEventListener('selectionchange', reportText);
  // A <select> opens the platform's picker, drawn by the app, not Chrome's popup, which a headless page never shows.
  if (isTop) {
    const selects = [];
    Object.defineProperty(window, '__webSimSelect', {
      value: (id, index) => {
        const select = selects[id];
        selects[id] = undefined;
        if (select === undefined || index < 0 || index === select.selectedIndex) return;
        select.selectedIndex = index;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
    // Date, time and colour inputs have no drawn picker yet: the app asks for the value as text.
    const DATE_TYPES = ['date', 'time', 'datetime-local', 'month', 'week', 'color'];
    Object.defineProperty(window, '__webSimSetValue', {
      value: (id, value) => {
        const input = selects[id];
        selects[id] = undefined;
        if (input === undefined || value === input.value) return;
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
      },
    });
    const openValue = (event, input) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== 'mousedown') return;
      input.focus();
      selects.push(input);
      send({ type: 'valueInput', id: selects.length - 1, inputType: input.type, value: input.value, min: input.min, max: input.max });
    };
    const open = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (target !== null && target.tagName === 'INPUT' && DATE_TYPES.includes(target.type) && !target.disabled && !target.readOnly) return openValue(event, target);
      const select = target === null ? null : target.closest('select');
      if (select === null || select.multiple || select.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.type !== 'mousedown') return;
      select.focus();
      selects.push(select);
      send({ type: 'select', id: selects.length - 1, options: [...select.options].map((option) => ({ label: option.label || option.text, disabled: option.disabled })), selectedIndex: select.selectedIndex });
    };
    document.addEventListener('mousedown', open, true);
    document.addEventListener('click', open, true);
  }
  if (isTop) {
    let title = null;
    const report = () => {
      if (document.title !== title) {
        title = document.title;
        send({ type: 'title', data: title });
      }
    };
    document.addEventListener('DOMContentLoaded', () => {
      report();
      new MutationObserver(report).observe(document.head ?? document.documentElement, { subtree: true, childList: true, characterData: true });
    }, { once: true });
  }
${before ? `  if (${!props.injectedJavaScriptBeforeContentLoadedForMainFrameOnly} || isTop) {\n${before}\n}\n` : ''}${
    after
      ? `  if (${!props.injectedJavaScriptForMainFrameOnly} || isTop) {
    const run = () => {
${after}
};
    ${props.platform === 'ios' ? "document.addEventListener('DOMContentLoaded', run, { once: true });" : "window.addEventListener('load', () => setTimeout(run, 0), { once: true });"}
  }\n`
      : ''
  }})();`
}

type Pending = { url: string; method?: string; body?: string; headers?: { name: string; value: string }[]; html?: string }

/** One WebView: its socket, and the page drawn into it. */
class WebViewSession {
  private readonly socket: WebSocket
  private readonly chrome: Chrome
  private page: Page | null = null
  private cdp: CDPSession | null = null
  private closePage: (() => Promise<void>) | null = null
  private closed = false
  private props: WebViewProps | null = null
  private viewport: Viewport | null = null
  private visible = true
  private casting = false
  private frameSession: number | null = null
  /** Frames sent since the session started, so a still frame taken while the page moved on is dropped. */
  private frames = 0
  private stillTimer: ReturnType<typeof setTimeout> | null = null
  /** Still frames sent and not yet drawn: their acks aren't the screencast's. */
  private stillAcks = 0
  private scriptId: string | null = null
  private mainFrameId = ''
  /** The source's first request, changed as the source asks (method, body, headers, HTML) when it comes. */
  private pending: Pending | null = null
  /** The HTML source and its `baseUrl`, loaded again when the history returns to it. */
  private html: Pending | null = null
  /** The HTML source with no `baseUrl` loads as a data URL; this is the URL it reports instead. */
  private dataUrl: { url: string; reported: string } | null = null
  /** Android doesn't ask the app about the loads it asks for itself (`loadUrl`). */
  private skipDecision: string | null = null
  private loading = false
  /** The URL of the page loading now, or last loaded. */
  private loadingUrl = ''
  /** The page's title, as the bootstrap script reports it (a page mid-navigation doesn't answer `Runtime.evaluate`). */
  private title = ''
  /** The history entries from before the source first loaded (the blank page Chrome opens with), which a WebView doesn't have. */
  private historyBase = 0
  private historyBaseSet = false
  private history = { url: '', canGoBack: false, canGoForward: false }
  private historyRead: Promise<void> = Promise.resolve()
  private errored = false
  private mainRequestId: string | null = null
  private nextNavigationType: string | null = null
  private readonly reasons = new Map<string, string>()
  private readonly decisions = new Map<number, (allow: boolean) => void>()
  private readonly dialogs = new Map<number, Dialog>()
  private nextId = 1
  private queue: Promise<unknown> = Promise.resolve()

  constructor(socket: WebSocket, chrome: Chrome) {
    this.socket = socket
    this.chrome = chrome
    socket.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) {
        return
      }
      let message: ClientMessage
      try {
        message = JSON.parse(String(data)) as ClientMessage
      } catch {
        return
      }
      this.receive(message)
    })
    socket.on('close', () => void this.close())
    socket.on('error', () => void this.close())
  }

  private send(message: ServerMessage) {
    if (this.socket.readyState === this.socket.OPEN) {
      this.socket.send(JSON.stringify(message))
    }
  }

  /** Runs CDP work in order, after the page is open; a failure (the page closing under it) is dropped. */
  private enqueue(work: () => Promise<unknown>) {
    this.queue = this.queue.then(work).catch((error: Error) => this.warn(error))
  }

  /** A failure, unless it's the page closing under the work. */
  private warn(error: Error) {
    if (!this.closed && !/Target (page, context or browser )?(has been )?closed|Session closed/i.test(error.message)) {
      console.warn(`\x1b[33mweb-sim\x1b[0m webview: ${error.message.split('\n')[0]}`)
    }
  }

  private receive(message: ClientMessage) {
    switch (message.type) {
      case 'open':
        this.props = message.props
        this.viewport = message.viewport
        this.visible = message.visible
        this.enqueue(() => this.open())
        return
      case 'ack': {
        if (this.stillAcks > 0) {
          this.stillAcks--
          return
        }
        // Not queued: the next frame shouldn't wait behind input.
        const frame = this.frameSession
        this.frameSession = null
        if (frame !== null) {
          void this.cdp?.send('Page.screencastFrameAck', { sessionId: frame }).catch(() => undefined)
        }
        return
      }
      case 'decision':
        this.decisions.get(message.lock)?.(message.allow)
        return
      case 'dialog': {
        const dialog = this.dialogs.get(message.id)
        this.dialogs.delete(message.id)
        void (message.accept ? dialog?.accept(message.text) : dialog?.dismiss())?.catch(() => undefined)
        return
      }
      case 'touch':
      case 'wheel':
      case 'key':
      case 'insertText':
        this.enqueue(() => this.input(message))
        return
      case 'edit':
        this.enqueue(() => this.edit(message.edit))
        return
      case 'blurField':
        this.enqueue(() => this.evaluate('document.activeElement?.blur()'))
        return
      case 'keyboardInset':
        this.enqueue(() => this.revealField(message.inset))
        return
      case 'select':
        this.enqueue(() => this.evaluate(`window.__webSimSelect?.(${Number(message.id)}, ${Number(message.index)})`))
        return
      case 'value':
        this.enqueue(() => this.evaluate(`window.__webSimSetValue?.(${Number(message.id)}, ${JSON.stringify(String(message.value))})`))
        return
      case 'files':
        this.enqueue(() => this.chooseFiles(message.id, message.files))
        return
      case 'props':
        this.enqueue(() => this.setProps(message.props))
        return
      case 'viewport':
        this.viewport = message.viewport
        this.enqueue(async () => {
          await this.emulate()
          await this.restartScreencast()
        })
        return
      case 'visible':
        this.visible = message.visible
        this.enqueue(() => this.restartScreencast())
        return
      case 'command':
        this.enqueue(() => this.command(message.name, message.args))
        return
    }
  }

  private async open() {
    const props = this.props
    if (props === null) {
      return
    }
    let opened: { page: Page; close: () => Promise<void> }
    try {
      opened = await this.chrome.newPage(props.incognito)
    } catch (error) {
      this.send({ type: 'fatal', message: (error as Error).message })
      return
    }
    if (this.closed) {
      await opened.close()
      return
    }
    const { page } = opened
    this.page = page
    this.closePage = opened.close
    const cdp = await page.context().newCDPSession(page)
    this.cdp = cdp
    this.listen(page, cdp)
    await Promise.all([cdp.send('Page.enable'), cdp.send('Network.enable'), cdp.send('Runtime.enable')])
    this.mainFrameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id
    await cdp.send('Runtime.addBinding', { name: BINDING })
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] })
    await cdp.send('Page.setInterceptFileChooserDialog', { enabled: true })
    await this.emulate()
    await this.setScripts()
    await this.restartScreencast()
    await this.load(props.source)
  }

  private listen(page: Page, cdp: CDPSession) {
    cdp.on('Page.screencastFrame', (frame) => {
      if (this.socket.readyState !== this.socket.OPEN) {
        return
      }
      this.frameSession = frame.sessionId
      this.frames++
      this.socket.send(Buffer.from(frame.data, 'base64'))
      this.scheduleStill()
    })
    cdp.on('Fetch.requestPaused', (event) => void this.onRequest(event).catch((error: Error) => this.warn(error)))
    cdp.on('Page.frameRequestedNavigation', (event) => {
      this.reasons.set(event.frameId, event.reason)
      if (event.frameId === this.mainFrameId && !isWebUrl(event.url)) {
        void this.external(event.url)
      }
    })
    cdp.on('Page.frameNavigated', (event) => {
      if (event.frame.parentId !== undefined) {
        return
      }
      this.mainFrameId = event.frame.id
      this.history.url = this.reportedUrl(event.frame.url + (event.frame.urlFragment ?? ''))
      // Finishing waits for the history, so the finished page's `canGoBack` is its own.
      this.historyRead = this.refreshHistory().catch((error: Error) => this.warn(error))
      // A navigation that made no request (a data URL, the back-forward cache) starts here.
      if (!this.loading && !event.frame.url.startsWith('chrome-error:')) {
        this.loading = true
        this.errored = false
        this.emitLoadingStart(this.reportedUrl(event.frame.url))
      }
    })
    // A same-document navigation (`pushState`, a fragment) changes the URL and the history, and fires no load events.
    cdp.on('Page.navigatedWithinDocument', (event) => {
      if (event.frameId === this.mainFrameId) {
        this.history.url = event.url
        this.historyRead = this.refreshHistory().catch((error: Error) => this.warn(error))
      }
    })
    cdp.on('Page.domContentEventFired', () => {
      if (this.loading) {
        this.emit('LoadingProgress', { progress: 0.5 })
      }
    })
    cdp.on('Page.frameStoppedLoading', (event) => {
      if (event.frameId !== this.mainFrameId || !this.loading) {
        return
      }
      this.loading = false
      if (!this.errored) {
        void this.historyRead.then(() => {
          this.emit('LoadingProgress', { progress: 1, loading: false })
          this.emit('LoadingFinish', { loading: false })
        })
      }
    })
    cdp.on('Network.responseReceived', (event) => {
      if (event.requestId === this.mainRequestId && event.response.status >= 400) {
        this.emit('HttpError', { statusCode: event.response.status, description: event.response.statusText })
      }
    })
    cdp.on('Network.loadingFailed', (event) => {
      if (event.requestId !== this.mainRequestId || event.canceled === true || event.errorText === 'net::ERR_ABORTED') {
        return
      }
      this.errored = true
      this.loading = false
      this.emit('LoadingError', { url: this.loadingUrl, ...netError(this.props?.platform ?? 'ios', event.errorText) })
    })
    cdp.on('Runtime.bindingCalled', (event) => {
      if (event.name !== BINDING) {
        return
      }
      let message: { type: string; data?: string; url?: string; top?: boolean; id?: number }
      try {
        message = JSON.parse(event.payload) as typeof message
      } catch {
        return
      }
      if (message.type === 'title') {
        this.title = message.data ?? ''
      } else if (message.type === 'message') {
        this.emit('Message', { data: message.data ?? '' })
      } else if (message.type === 'external' && message.url !== undefined) {
        void this.external(message.url, message.top !== false)
      } else if (message.type === 'field' || message.type === 'fieldText' || message.type === 'select' || message.type === 'valueInput') {
        this.send(message as unknown as ServerMessage)
      }
    })
    // `<input type="file">`: the app shows the photo library or the camera, and sends back what was picked.
    cdp.on('Page.fileChooserOpened', (event) => void this.openFileChooser(event).catch((error: Error) => this.warn(error)))
    cdp.on('Inspector.targetCrashed', () => {
      this.emit(this.props?.platform === 'android' ? 'RenderProcessGone' : 'ContentProcessDidTerminate', { didCrash: true })
    })
    page.on('dialog', (dialog) => {
      const type = dialog.type()
      if (type === 'beforeunload') {
        void dialog.accept().catch(() => undefined)
        return
      }
      const id = this.nextId++
      this.dialogs.set(id, dialog)
      this.send({ type: 'dialog', id, kind: type as 'alert' | 'confirm' | 'prompt', message: dialog.message(), defaultValue: dialog.defaultValue(), url: page.url() })
    })
    // `window.open` and `target="_blank"`: onOpenWindow when the app listens, else iOS loads it in this WebView and
    // Android (with multiple windows supported, the default) hands it to the system.
    page.on('popup', (popup) => {
      const url = popup.url()
      void popup.close().catch(() => undefined)
      const props = this.props
      if (props === null || url === '' || url === 'about:blank') {
        return
      }
      if (props.hasOnOpenWindowEvent) {
        this.emit('OpenWindow', { targetUrl: url }, false)
      } else if (props.platform === 'android' && props.setSupportMultipleWindows) {
        this.send({ type: 'openURL', url })
      } else {
        this.enqueue(() => this.load({ uri: url }))
      }
    })
  }

  /**
   * The page's state, as the native view reports it with each event. The history is the last one read: CDP doesn't
   * answer for a page whose navigation is held for the app's decision.
   */
  private navigationState(url?: string): NavigationState {
    return { url: url ?? this.history.url, title: this.title, loading: this.loading, canGoBack: this.history.canGoBack, canGoForward: this.history.canGoForward }
  }

  /** Reads the history again, after a navigation commits. */
  private async refreshHistory() {
    const cdp = this.cdp
    if (cdp === null) {
      return
    }
    // Just after a navigation to another site commits, the page can briefly not answer; it does a moment later.
    let history: { currentIndex: number; entries: { url: string }[] } | null = null
    for (let attempt = 0; history === null; attempt++) {
      try {
        history = await cdp.send('Page.getNavigationHistory')
      } catch (error) {
        if (attempt === 4 || !/Not attached to an active page/.test((error as Error).message)) {
          throw error
        }
        await new Promise((resolve) => setTimeout(resolve, 50 * (attempt + 1)))
      }
    }
    const { currentIndex, entries } = history
    if (!this.historyBaseSet) {
      // The blank page Chrome opens with is no page of the WebView's.
      this.historyBaseSet = true
      this.historyBase = currentIndex
    }
    this.history = {
      url: this.reportedUrl(entries[currentIndex]?.url ?? ''),
      canGoBack: currentIndex > this.historyBase,
      canGoForward: currentIndex < entries.length - 1,
    }
  }

  private reportedUrl(url: string): string {
    return this.dataUrl !== null && url === this.dataUrl.url ? this.dataUrl.reported : url
  }

  private emit(name: string, extra: Record<string, unknown>, withState = true) {
    const state = withState ? this.navigationState(typeof extra.url === 'string' ? extra.url : undefined) : {}
    this.send({ type: 'event', name, event: { ...state, ...extra } })
  }

  private emitLoadingStart(url: string) {
    this.title = ''
    this.loadingUrl = url
    const type = this.nextNavigationType ?? navigationType(this.reasons.get(this.mainFrameId))
    this.nextNavigationType = null
    this.reasons.delete(this.mainFrameId)
    const ios = this.props?.platform === 'ios'
    this.emit('LoadingStart', { url, loading: true, ...(ios ? { navigationType: type, mainDocumentURL: url } : {}) })
    this.emit('LoadingProgress', { url, progress: 0.1 })
  }

  /** Asks the app whether a navigation may start, as `onShouldStartLoadWithRequest` does with a lock on the phone. */
  private async decide(url: string, isTopFrame: boolean, type: string): Promise<boolean> {
    const lock = this.nextId++
    const state = this.navigationState()
    const ios = this.props?.platform === 'ios'
    const event = ios ? { ...state, url, lockIdentifier: lock, navigationType: type, mainDocumentURL: isTopFrame ? url : state.url, isTopFrame, hasTargetFrame: true } : { ...state, url, lockIdentifier: lock, isTopFrame }
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => finish(true), DECISION_TIMEOUT_MS)
      const finish = (allow: boolean) => {
        clearTimeout(timer)
        this.decisions.delete(lock)
        resolve(allow)
      }
      this.decisions.set(lock, finish)
      this.send({ type: 'shouldStart', lock, event })
    })
  }

  /** A navigation to a URL the browser doesn't load (`tel:`): asked of the app, which hands it to the system if it isn't allowed. */
  private async external(url: string, isTopFrame = true) {
    await this.decide(url, isTopFrame, 'click')
  }

  private async onRequest(event: { requestId: string; request: { url: string }; frameId: string; networkId?: string }) {
    const cdp = this.cdp
    const props = this.props
    if (cdp === null || props === null) {
      return
    }
    const url = event.request.url
    const isTopFrame = event.frameId === this.mainFrameId
    // Back, forward or reload to an HTML source's page loads the HTML again, as the platform's history keeps it.
    const type = this.nextNavigationType ?? navigationType(this.reasons.get(event.frameId))
    const html = this.html
    const revisit = isTopFrame && html !== null && sameDocument(html.url, url) && (type === 'backforward' || type === 'reload') ? html : null
    const pending = isTopFrame && this.pending !== null && sameDocument(this.pending.url, url) ? this.pending : revisit
    if (pending !== null) {
      this.pending = null
    }
    // Chrome's error page tries the page again by itself; a WebView's doesn't.
    if (isTopFrame && this.errored && pending === null && this.nextNavigationType === null && sameDocument(url, this.loadingUrl)) {
      await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Aborted' })
      return
    }
    const ios = props.platform === 'ios'
    // Android asks about navigations in the main frame, and not about the loads the app asks for.
    const ask = ios || (isTopFrame && (this.skipDecision === null || !sameDocument(this.skipDecision, url)))
    if (pending !== null || this.skipDecision !== null) {
      this.skipDecision = null
    }
    if (ask && !(await this.decide(url, isTopFrame, type))) {
      await cdp.send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Aborted' })
      if (isTopFrame) {
        this.reasons.delete(event.frameId)
        this.nextNavigationType = null
      }
      return
    }
    if (isTopFrame) {
      this.mainRequestId = event.networkId ?? event.requestId
      this.loading = true
      this.errored = false
      this.emitLoadingStart(url)
    }
    if (pending?.html !== undefined) {
      await cdp.send('Fetch.fulfillRequest', {
        requestId: event.requestId,
        responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/html; charset=utf-8' }],
        body: Buffer.from(pending.html).toString('base64'),
      })
      return
    }
    if (pending !== null && (pending.method !== undefined || pending.body !== undefined || pending.headers !== undefined)) {
      const request = event.request as { headers?: Record<string, string> }
      const headers = { ...(request.headers ?? {}) }
      for (const { name, value } of pending.headers ?? []) {
        headers[name] = value
      }
      await cdp.send('Fetch.continueRequest', {
        requestId: event.requestId,
        method: pending.method?.toUpperCase(),
        postData: pending.body !== undefined ? Buffer.from(pending.body).toString('base64') : undefined,
        headers: Object.entries(headers).map(([name, value]) => ({ name, value })),
      })
      return
    }
    await cdp.send('Fetch.continueRequest', { requestId: event.requestId })
  }

  private async load(source: WebViewSource | null) {
    const cdp = this.cdp
    if (cdp === null) {
      return
    }
    this.dataUrl = null
    this.html = null
    if (source?.html !== undefined) {
      const base = source.baseUrl
      if (base !== undefined && /^https?:/i.test(base)) {
        this.pending = { url: base, html: source.html }
        this.html = this.pending
        this.skipDecision = base
        await cdp.send('Page.navigate', { url: base })
        return
      }
      // No origin to give the HTML: a data URL, reported as the platform reports an HTML string with no base.
      const url = `data:text/html;charset=utf-8;base64,${Buffer.from(source.html).toString('base64')}`
      this.dataUrl = { url, reported: base ?? 'about:blank' }
      await cdp.send('Page.navigate', { url })
      return
    }
    const uri = source?.uri
    if (uri === undefined || uri === '') {
      return
    }
    if (!isWebUrl(uri)) {
      this.send({ type: 'openURL', url: uri })
      return
    }
    this.pending = { url: uri, method: source?.method, body: source?.body, headers: source?.headers }
    this.skipDecision = uri
    await cdp.send('Page.navigate', { url: uri })
  }

  private async setProps(props: WebViewProps) {
    const previous = this.props
    this.props = props
    if (previous === null || this.cdp === null) {
      return
    }
    if (
      previous.userAgent !== props.userAgent ||
      previous.appearance !== props.appearance ||
      previous.javaScriptEnabled !== props.javaScriptEnabled ||
      JSON.stringify([previous.languages, previous.timeZone, previous.screen]) !== JSON.stringify([props.languages, props.timeZone, props.screen])
    ) {
      await this.emulate()
    }
    if (bootstrapScript(previous) !== bootstrapScript(props)) {
      await this.setScripts()
    }
    if (JSON.stringify(previous.source) !== JSON.stringify(props.source)) {
      await this.load(props.source)
    }
  }

  private async setScripts() {
    const cdp = this.cdp
    const props = this.props
    if (cdp === null || props === null) {
      return
    }
    if (this.scriptId !== null) {
      await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: this.scriptId })
    }
    this.scriptId = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: bootstrapScript(props) })).identifier
  }

  /** The page sees the phone's WebView: its size and pixel ratio, a touch screen, its user agent, the app's appearance. */
  private async emulate() {
    const cdp = this.cdp
    const props = this.props
    const viewport = this.viewport
    if (cdp === null || props === null || viewport === null) {
      return
    }
    const width = Math.max(1, Math.round(viewport.width))
    const height = Math.max(1, Math.round(viewport.height))
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: viewport.pixelRatio,
      mobile: true,
      // `screen` is the phone's, not the WebView's box, as on the device.
      screenWidth: Math.round(props.screen?.width ?? width),
      screenHeight: Math.round(props.screen?.height ?? height),
    })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
    await cdp.send('Emulation.setUserAgentOverride', {
      userAgent: props.userAgent,
      acceptLanguage: acceptLanguage(props.languages ?? []),
      platform: props.platform === 'ios' ? 'iPhone' : 'Linux armv8l',
      // WebKit sends no client hints; Android's WebView sends its own brand, as the user agent's Chrome version.
      ...(props.platform === 'android' ? { userAgentMetadata: androidMetadata(props) } : {}),
    })
    const language = props.languages?.[0]
    if (language !== undefined) {
      await cdp.send('Emulation.setLocaleOverride', { locale: language.replace(/-/g, '_') }).catch(() => cdp.send('Emulation.setLocaleOverride', {}))
    }
    if (props.timeZone) {
      await cdp.send('Emulation.setTimezoneOverride', { timezoneId: props.timeZone }).catch((error: Error) => this.warn(error))
    }
    await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: props.appearance }] })
    await cdp.send('Emulation.setScriptExecutionDisabled', { value: !props.javaScriptEnabled })
  }

  /**
   * Once the page stops moving, a lossless frame at the page's full resolution replaces the last JPEG, so still text
   * is as sharp as the app's own. The screencast's JPEGs, quick to make and send, are only for motion.
   */
  private scheduleStill() {
    if (this.stillTimer !== null) {
      clearTimeout(this.stillTimer)
    }
    this.stillTimer = setTimeout(() => {
      this.stillTimer = null
      void this.sendStill().catch((error: Error) => this.warn(error))
    }, STILL_AFTER_MS)
  }

  private async sendStill() {
    const cdp = this.cdp
    if (cdp === null || !this.visible || this.socket.readyState !== this.socket.OPEN) {
      return
    }
    const before = this.frames
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true, optimizeForSpeed: true })
    // A frame that came in meanwhile is newer than what this shows; the next pause takes another.
    if (this.frames !== before || this.socket.readyState !== this.socket.OPEN) {
      return
    }
    this.stillAcks++
    this.socket.send(Buffer.from(data, 'base64'))
  }

  /** Frames at the size the app draws them, and none while the WebView can't be seen. */
  private async restartScreencast() {
    const cdp = this.cdp
    const viewport = this.viewport
    if (cdp === null || viewport === null) {
      return
    }
    if (this.casting) {
      await cdp.send('Page.stopScreencast')
      this.casting = false
      this.frameSession = null
    }
    if (!this.visible) {
      return
    }
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 85,
      maxWidth: Math.max(1, Math.round(viewport.width * viewport.frameScale)),
      maxHeight: Math.max(1, Math.round(viewport.height * viewport.frameScale)),
      everyNthFrame: 1,
    })
    this.casting = true
  }

  private async input(message: Extract<ClientMessage, { type: 'touch' | 'wheel' | 'key' | 'insertText' }>) {
    const cdp = this.cdp
    if (cdp === null) {
      return
    }
    switch (message.type) {
      case 'touch':
        await cdp.send('Input.dispatchTouchEvent', {
          type: message.kind,
          touchPoints: message.kind === 'touchEnd' || message.kind === 'touchCancel' ? [] : [{ x: message.x, y: message.y, id: 1, radiusX: 10, radiusY: 10, force: 1 }],
        })
        return
      case 'wheel':
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: message.x, y: message.y, deltaX: message.deltaX, deltaY: message.deltaY })
        return
      case 'key':
        await cdp.send('Input.dispatchKeyEvent', {
          type: message.kind === 'keyDown' && message.text === '' ? 'rawKeyDown' : message.kind,
          key: message.key,
          code: message.code,
          windowsVirtualKeyCode: message.keyCode,
          nativeVirtualKeyCode: message.keyCode,
          text: message.kind === 'keyDown' && message.text !== '' ? message.text : undefined,
          unmodifiedText: message.kind === 'keyDown' && message.text !== '' ? message.text : undefined,
          modifiers: message.modifiers,
        })
        return
      case 'insertText':
        await cdp.send('Input.insertText', { text: message.text })
        return
    }
  }

  private async evaluate(expression: string) {
    await this.cdp?.send('Runtime.evaluate', { expression })
  }

  private async key(key: string, code: string, keyCode: number, text?: string) {
    const cdp = this.cdp
    if (cdp === null) {
      return
    }
    await cdp.send('Input.dispatchKeyEvent', { type: text === undefined ? 'rawKeyDown' : 'keyDown', key, code, windowsVirtualKeyCode: keyCode, text, unmodifiedText: text })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode })
  }

  /** A drawn key's edit, as the page's own key events and text input, so the page sees typing. */
  private async edit(edit: KeyboardEdit) {
    const cdp = this.cdp
    if (cdp === null) {
      return
    }
    switch (edit.type) {
      case 'insert':
        await cdp.send('Input.insertText', { text: edit.text })
        return
      case 'delete':
        await this.key('Backspace', 'Backspace', 8)
        return
      case 'replace':
        for (let i = 0; i < edit.length; i++) {
          await this.key('Backspace', 'Backspace', 8)
        }
        await cdp.send('Input.insertText', { text: edit.text })
        return
      case 'return':
        await this.key('Enter', 'Enter', 13, '\r')
        return
    }
  }

  /** The focused field scrolled clear of the keyboard, which covers the bottom `inset` points of the page. */
  private async revealField(inset: number) {
    if (inset <= 0) {
      return
    }
    await this.evaluate(`(() => {
      const field = document.activeElement;
      if (field === null || field === document.body) return;
      const rect = field.getBoundingClientRect();
      const bottom = innerHeight - ${Math.round(inset)} - 12;
      if (rect.bottom > bottom) scrollBy({ top: rect.bottom - bottom, behavior: 'smooth' });
    })()`)
  }

  private readonly choosers = new Map<number, number>()
  private uploadDir: string | null = null

  private async openFileChooser(event: { backendNodeId?: number; mode: string }) {
    const cdp = this.cdp
    if (cdp === null || event.backendNodeId === undefined) {
      return
    }
    const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: event.backendNodeId })
    const { result } = await cdp.send('Runtime.callFunctionOn', {
      objectId: object.objectId,
      functionDeclaration: 'function () { return { accept: this.accept || \'\', capture: this.hasAttribute(\'capture\') } }',
      returnByValue: true,
    })
    const { accept, capture } = result.value as { accept: string; capture: boolean }
    const id = this.nextId++
    this.choosers.set(id, event.backendNodeId)
    this.send({ type: 'files', id, accept, capture, multiple: event.mode === 'selectMultiple' })
  }

  private async chooseFiles(id: number, files: { name: string; dataUrl: string }[]) {
    const cdp = this.cdp
    const backendNodeId = this.choosers.get(id)
    this.choosers.delete(id)
    if (cdp === null || backendNodeId === undefined || files.length === 0) {
      return
    }
    this.uploadDir ??= mkdtempSync(path.join(os.tmpdir(), 'web-sim-webview-'))
    const paths = files.map((file, index) => {
      const target = path.join(this.uploadDir!, `${id}-${index}`)
      const name = path.basename(file.name) || `file-${index}`
      const full = path.join(target, name)
      mkdirSync(target, { recursive: true })
      writeFileSync(full, Buffer.from(file.dataUrl.slice(file.dataUrl.indexOf(',') + 1), 'base64'))
      return full
    })
    await cdp.send('DOM.setFileInputFiles', { files: paths, backendNodeId })
  }

  /** The native view's commands, as `Commands` from its codegen spec names them. */
  private async command(name: string, args: unknown[]) {
    const cdp = this.cdp
    const props = this.props
    if (cdp === null || props === null) {
      return
    }
    const history = async (step: number) => {
      const { currentIndex, entries } = await cdp.send('Page.getNavigationHistory')
      const entry = currentIndex + step >= this.historyBase ? entries[currentIndex + step] : undefined
      if (entry !== undefined) {
        this.nextNavigationType = 'backforward'
        await cdp.send('Page.navigateToHistoryEntry', { entryId: entry.id })
      }
    }
    switch (name) {
      case 'goBack':
        await history(-1)
        return
      case 'goForward':
        await history(1)
        return
      case 'reload':
        this.nextNavigationType = 'reload'
        await cdp.send('Page.reload')
        return
      case 'stopLoading':
        await cdp.send('Page.stopLoading')
        return
      case 'injectJavaScript':
        await cdp.send('Runtime.evaluate', { expression: String(args[0] ?? '') })
        return
      case 'postMessage': {
        // As each platform's WebView sends it: iOS on `window`, Android on `document`.
        const data = JSON.stringify(String(args[0] ?? ''))
        const target = props.platform === 'ios' ? 'window' : 'document'
        await cdp.send('Runtime.evaluate', { expression: `${target}.dispatchEvent(new MessageEvent('message', { data: ${data} }));` })
        return
      }
      case 'loadUrl':
        await this.load({ uri: String(args[0] ?? '') })
        return
      case 'clearCache':
        await cdp.send('Network.clearBrowserCache')
        return
      case 'clearHistory':
        await cdp.send('Page.resetNavigationHistory')
        this.historyBase = 0
        await this.refreshHistory()
        return
      case 'requestFocus':
      case 'clearFormData':
        return
    }
  }

  async close() {
    if (this.closed) {
      return
    }
    this.closed = true
    if (this.stillTimer !== null) {
      clearTimeout(this.stillTimer)
    }
    for (const decide of this.decisions.values()) {
      decide(false)
    }
    const close = this.closePage
    this.closePage = null
    await this.queue
    await close?.()
  }
}

/** Two URLs for the same document: the fragment isn't sent. */
function sameDocument(a: string, b: string): boolean {
  return a.split('#')[0] === b.split('#')[0]
}

let chrome: Chrome | null = null

/**
 * The WebViews' socket on the dev server. Chrome is shared by every server this process runs (a restart keeps the
 * pages open), and opened only when the first WebView mounts.
 */
export function webviewHost(): Plugin {
  const sockets = new WebSocketServer({ noServer: true, perMessageDeflate: false })
  return {
    name: 'web-sim:webview',
    configureServer(server) {
      const port = server.config.server.port ?? 0
      chrome ??= new Chrome(path.join(server.config.root, 'node_modules', '.cache', 'web-sim', `webview-${port}`))
      const browser = chrome
      server.httpServer?.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
        if ((req.url ?? '').split('?')[0] !== WEBVIEW_PATH) {
          return
        }
        sockets.handleUpgrade(req, socket, head, (ws) => new WebViewSession(ws, browser))
      })
    },
  }
}
