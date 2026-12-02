import type {
  AppInfo,
  Dialog,
  DialogResult,
  HapticCall,
  HapticKind,
  PermissionKind,
  PermissionStatus,
  SimHost,
  SimNotification,
  SimState,
  StatusBarStyle,
  StatusBarUpdate,
} from '../../runtime/index.ts'
import type { Appearance, Device, Orientation } from '../../devices/types.ts'
import type { ShellPlugin } from '../../plugin/types.ts'
import type { EventInput } from '../../node/events/shared.ts'
import { APP, brief, EventLog, type Origin, SYSTEM, USER } from './events.ts'
import { PluginStore } from './plugins.ts'

const STORAGE_KEY = 'web-sim:state'
/** The plugin that keeps the permissions, when it is loaded. */
const PERMISSIONS = 'permissions'

type Size = { width: number; height: number }

type Stored = {
  deviceId: string
  orientation: Orientation
  appearance: Appearance
  /** Resizable devices' sizes, by device id, in portrait points. */
  sizes?: Record<string, Size>
}

/** What the app last asked of the status bar; the focused screen's `screenStyle`, when set, wins over `style`. */
export type StatusBarState = { style: StatusBarStyle; hidden: boolean; screenStyle: StatusBarStyle | null }

/** The call a haptic of this kind most likely came from, for callers that don't say. */
const hapticCall = (kind: HapticKind): HapticCall => ({
  method: kind === 'selection' ? 'selection' : kind === 'success' || kind === 'warning' || kind === 'error' ? 'notification' : 'impact',
})

export type QueuedDialog = { id: number; dialog: Dialog; span: string; resolve: (result: DialogResult) => void }

export type QueuedNotification = SimNotification & { key: number; span: string; resolve: (tapped: boolean) => void }

/**
 * The system UI the shell draws over the app. A new object on every change, so React sees it change.
 */
export type SystemUi = {
  dialogs: QueuedDialog[]
  splash: { visible: boolean; fadeMs: number }
  notifications: QueuedNotification[]
  permissions: Partial<Record<PermissionKind, PermissionStatus>>
  orientationLock: Orientation | null
  navigationBar: { style: StatusBarStyle; hidden: boolean }
}

/**
 * The simulator's state, kept by the shell and read by the app through `window.__webSimHost`. The device,
 * orientation and appearance survive reloads; the status bar is whatever the running app last asked for.
 */
export class HostStore implements SimHost {
  private listeners = new Set<() => void>()
  private state: SimState
  private statusBar: StatusBarState = { style: 'default', hidden: false, screenStyle: null }
  private ui: SystemUi
  private nextId = 1
  private sizes: Record<string, Size>
  private splashPrevented = false
  /** What the app last passed to `Appearance.setColorScheme` this run; null follows its config. */
  private appColorScheme: Appearance | null = null

  readonly devices: Device[]
  readonly app: AppInfo
  readonly plugins: PluginStore
  readonly events: EventLog

  constructor(devices: Device[], defaultDeviceId: string, app: AppInfo, plugins: ShellPlugin[] = []) {
    this.devices = devices
    this.app = app
    this.ui = {
      dialogs: [],
      splash: { visible: false, fadeMs: 0 },
      notifications: [],
      permissions: {},
      orientationLock: null,
      navigationBar: { style: 'auto', hidden: false },
    }
    const stored = readStored()
    this.sizes = stored?.sizes ?? {}
    const device =
      devices.find((candidate) => candidate.id === stored?.deviceId) ??
      devices.find((candidate) => candidate.id === defaultDeviceId) ??
      devices[0]
    this.state = this.withAppAppearance({
      device: this.sized(device),
      orientation: stored?.orientation ?? 'portrait',
      appearance: stored?.appearance ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
    })
    this.events = new EventLog()
    this.plugins = new PluginStore(plugins, app.slug, () => this.state, (kind, result, origin) => this.answerDialogs(kind, result, origin), this.events)
    // With the permissions plugin, its state is the permissions: its panel and the CLI change them too.
    if (this.plugins.get(PERMISSIONS) !== undefined) {
      this.ui.permissions = this.plugins.get(PERMISSIONS) as SystemUi['permissions']
      this.plugins.subscribe(PERMISSIONS, () => this.setUi({ permissions: this.plugins.get(PERMISSIONS) as SystemUi['permissions'] }))
    }
  }

  getState = (): SimState => this.state

  private relauncher: ((work: () => Promise<void>) => Promise<void>) | null = null

  /** The shell sets how the app is stopped and started again; returns its removal. */
  onRelaunch(relauncher: (work: () => Promise<void>) => Promise<void>): () => void {
    this.relauncher = relauncher
    return () => {
      if (this.relauncher === relauncher) {
        this.relauncher = null
      }
    }
  }

  relaunch = async (work: () => Promise<void> = async () => undefined): Promise<void> => {
    if (this.relauncher === null) {
      await work()
      return
    }
    await this.relauncher(work)
  }

  getStatusBar = (): StatusBarState => this.statusBar

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setStatusBar = (update: StatusBarUpdate): void => {
    const next: StatusBarState = {
      style: update.style ?? this.statusBar.style,
      hidden: update.hidden ?? this.statusBar.hidden,
      screenStyle: update.screenStyle === undefined ? this.statusBar.screenStyle : update.screenStyle,
    }
    if (next.style !== this.statusBar.style || next.hidden !== this.statusBar.hidden || next.screenStyle !== this.statusBar.screenStyle) {
      this.statusBar = next
      const style = next.screenStyle ?? next.style
      this.log({
        kind: 'ui.statusBar',
        level: 'debug',
        summary: `Status bar: ${style === 'default' ? 'default, follows the content under it' : style}${next.screenStyle !== null ? ' (screen)' : ''}${next.hidden ? ', hidden' : ''}`,
        data: next,
      })
      this.emit()
    }
  }

  getUi = (): SystemUi => this.ui

  /** Adds an event to the log. The app's `log()` from `web-sim/runtime` comes here, so its events are the app's. */
  log = (input: EventInput & { maxString?: number }): void => {
    this.events.log({ actor: 'app', ...input })
  }

  /**
   * A new app run: the status bar as the OS draws it, the splash screen up, and no dialogs or banners left from the
   * last run.
   */
  startRun(): void {
    this.events.startRun()
    const { device, orientation, appearance } = this.state
    const appStyle = this.app.userInterfaceStyle?.[device.platform] ?? 'automatic'
    this.events.log({
      kind: 'sim.launch',
      actor: 'system',
      summary: `Launch on ${device.label} (${device.platform}), ${orientation}, ${appearance}${appStyle !== 'automatic' && appStyle !== appearance ? ` (the app pins ${appStyle})` : ''}`,
      data: { device: device.id, platform: device.platform, orientation, appearance, userInterfaceStyle: appStyle, width: device.screen.width, height: device.screen.height },
    })
    this.ui.dialogs.forEach((queued) => queued.resolve({ button: -1 }))
    this.ui.notifications.forEach((queued) => queued.resolve(false))
    this.statusBar = { style: 'default', hidden: false, screenStyle: null }
    this.splashPrevented = false
    if (this.appColorScheme !== null) {
      this.appColorScheme = null
      this.update({})
    }
    this.plugins.startRun()
    this.setUi({
      dialogs: [],
      notifications: [],
      splash: { visible: this.app.splash !== null, fadeMs: 0 },
      orientationLock: null,
      navigationBar: { style: 'auto', hidden: false },
    })
  }

  setOrientationLock = (lock: Orientation | null): void => {
    if (lock !== this.ui.orientationLock) {
      this.log({ kind: 'sim.orientationLock', summary: lock === null ? 'Orientation unlocked' : `Orientation locked to ${lock}`, data: { lock } })
    }
    this.setUi({ orientationLock: lock })
    if (lock !== null && lock !== this.state.orientation) {
      this.setOrientation(lock, APP)
    }
  }

  getOrientationLock = (): Orientation | null => this.ui.orientationLock

  setNavigationBar = (update: { style?: StatusBarStyle; hidden?: boolean }): void => {
    this.log({ kind: 'ui.navigationBar', level: 'debug', summary: `Navigation bar: ${brief(update)}`, data: update })
    this.setUi({ navigationBar: { ...this.ui.navigationBar, ...update } })
  }

  getNavigationBar = (): { style: StatusBarStyle; hidden: boolean } => this.ui.navigationBar
  showDialog = (dialog: Dialog): Promise<DialogResult> =>
    new Promise((resolve) => {
      const queued: QueuedDialog = { id: this.nextId++, dialog, span: this.events.span('dialog'), resolve }
      this.log({ kind: 'ui.dialog.shown', span: queued.span, summary: `${dialogName(dialog)} shown`, data: dialogData(dialog) })
      this.setUi({ dialogs: [...this.ui.dialogs, queued] })
    })

  /** Answers a dialog: by default the user's press on it, else a plugin's action or the CLI standing in for them. */
  respondToDialog(id: number, result: DialogResult, origin: Origin = USER): void {
    const queued = this.ui.dialogs.find((candidate) => candidate.id === id)
    if (queued !== undefined) {
      this.events.log({
        kind: 'ui.dialog.answered',
        actor: origin.actor,
        cause: origin.cause,
        span: queued.span,
        summary: `${dialogName(queued.dialog)} answered: ${dialogAnswer(queued.dialog, result)}`,
        data: { button: result.button, label: dialogAnswer(queued.dialog, result), text: result.text, selected: result.selected },
      })
      this.setUi({ dialogs: this.ui.dialogs.filter((candidate) => candidate !== queued) })
      queued.resolve(result)
    }
  }

  /** Answers every open dialog of a kind with `result`, as if the user had. Returns how many it answered. */
  answerDialogs(kind: Dialog['kind'], result: DialogResult, origin: Origin = USER): number {
    const open = this.ui.dialogs.filter((queued) => queued.dialog.kind === kind)
    open.forEach((queued) => this.respondToDialog(queued.id, result, origin))
    return open.length
  }

  /** A haptic shows nowhere on the device: it is an entry in the event log, one kind for each of the app's calls. */
  haptic = (kind: HapticKind, call: HapticCall = hapticCall(kind)): void => {
    const field = call.method === 'impact' ? 'style' : 'type'
    const named = call.method === 'android' ? call.type : kind
    this.log({
      kind: `haptics.${call.method}`,
      summary: call.method === 'selection' ? 'Haptic selection' : `Haptic ${call.method}: ${named}`,
      data: call.method === 'selection' ? {} : call.method === 'android' ? { type: call.type, as: kind } : { [field]: kind },
    })
  }

  getPermission = (kind: PermissionKind): PermissionStatus => this.ui.permissions[kind] ?? 'undetermined'

  setPermission = (kind: PermissionKind, status: PermissionStatus): void => {
    if (this.plugins.get(PERMISSIONS) !== undefined) {
      this.plugins.set(PERMISSIONS, { [kind]: status })
    } else {
      this.log({ kind: 'permissions.state', summary: `permissions: ${kind}=${status}`, data: { [kind]: status } })
      this.setUi({ permissions: { ...this.ui.permissions, [kind]: status } })
    }
  }

  /** The toolbar's reset: every permission back to not asked. */
  resetPermissions(origin: Origin = USER): void {
    if (this.plugins.get(PERMISSIONS) !== undefined) {
      this.plugins.reset(PERMISSIONS, origin)
    } else {
      this.events.log({ kind: 'permissions.reset', actor: origin.actor, cause: origin.cause, summary: 'Permissions reset' })
      this.setUi({ permissions: {} })
    }
  }

  notify = (notification: SimNotification): Promise<boolean> =>
    new Promise((resolve) => {
      const queued: QueuedNotification = { ...notification, key: this.nextId++, span: `notification-${notification.id}`, resolve }
      this.log({
        kind: 'ui.banner.shown',
        span: queued.span,
        summary: `Banner: ${[notification.title, notification.body].filter(Boolean).join(' — ') || notification.id}`,
        data: notification,
      })
      this.setUi({ notifications: [...this.ui.notifications, queued] })
    })

  /** A banner goes away: tapped or swiped by the user, or timed out (`system`). */
  dismissNotification(key: number, tapped: boolean, origin: Origin = tapped ? USER : SYSTEM): void {
    const queued = this.ui.notifications.find((candidate) => candidate.key === key)
    if (queued !== undefined) {
      this.events.log({
        kind: tapped ? 'ui.banner.tapped' : 'ui.banner.dismissed',
        actor: origin.actor,
        cause: origin.cause,
        span: queued.span,
        summary: `Banner ${tapped ? 'tapped' : 'dismissed'}: ${queued.title ?? queued.body ?? queued.id}`,
        data: { id: queued.id },
      })
      this.setUi({ notifications: this.ui.notifications.filter((candidate) => candidate !== queued) })
      queued.resolve(tapped)
    }
  }

  preventAutoHideSplash = (): void => {
    this.splashPrevented = true
  }

  hideSplash = (options?: { fade?: boolean; duration?: number }): void => {
    if (this.ui.splash.visible) {
      this.events.log({ kind: 'ui.splash.hidden', level: 'debug', actor: this.splashPrevented ? 'app' : 'system', summary: 'Splash screen hidden' })
      this.setUi({ splash: { visible: false, fadeMs: options?.fade === false ? 0 : (options?.duration ?? 250) } })
    }
  }

  appRendered = (): void => {
    if (!this.splashPrevented) {
      this.hideSplash()
    }
  }

  private setUi(change: Partial<SystemUi>): void {
    this.ui = { ...this.ui, ...change }
    this.emit()
  }

  setDevice(id: string, origin: Origin = USER): void {
    const device = this.devices.find((candidate) => candidate.id === id)
    if (device !== undefined && device.id !== this.state.device.id) {
      const sized = this.sized(device)
      this.events.log({
        kind: 'sim.device',
        actor: origin.actor,
        cause: origin.cause,
        summary: `Device: ${device.label} (${device.platform})`,
        data: { device: device.id, platform: device.platform, width: sized.screen.width, height: sized.screen.height },
      })
      this.update({ device: sized })
    }
  }

  /** A resizable device with the size it was last given. */
  private sized(device: Device): Device {
    const size = device.resizable === undefined ? undefined : this.sizes[device.id]
    return size === undefined ? device : { ...device, screen: size }
  }

  /**
   * Resizes a resizable device's screen, in portrait points, within its bounds. Other devices keep their size.
   * Returns the size it got.
   */
  setScreenSize(size: Size, origin: Origin = USER): Size {
    const { device } = this.state
    if (device.resizable === undefined) {
      return device.screen
    }
    const { min, max } = device.resizable
    const clamped = {
      width: Math.round(Math.min(max.width, Math.max(min.width, size.width))),
      height: Math.round(Math.min(max.height, Math.max(min.height, size.height))),
    }
    if (clamped.width !== device.screen.width || clamped.height !== device.screen.height) {
      this.sizes = { ...this.sizes, [device.id]: clamped }
      this.events.log({ kind: 'sim.resize', actor: origin.actor, cause: origin.cause, summary: `Screen: ${clamped.width}×${clamped.height}`, data: clamped })
      this.update({ device: { ...device, screen: clamped } })
    }
    return clamped
  }

  setOrientation(orientation: Orientation, origin: Origin = USER): void {
    if (orientation !== this.state.orientation) {
      this.events.log({ kind: 'sim.orientation', actor: origin.actor, cause: origin.cause, summary: `Orientation: ${orientation}`, data: { orientation } })
    }
    this.update({ orientation })
  }

  setAppearance(appearance: Appearance, origin: Origin = USER): void {
    if (appearance !== this.state.appearance) {
      this.events.log({ kind: 'sim.appearance', actor: origin.actor, cause: origin.cause, summary: `Appearance: ${appearance}`, data: { appearance } })
    }
    this.update({ appearance })
  }

  setAppColorScheme = (scheme: Appearance | null): void => {
    if (scheme !== this.appColorScheme) {
      this.appColorScheme = scheme
      this.log({ kind: 'app.colorScheme', summary: `Appearance.setColorScheme(${scheme === null ? 'unspecified' : scheme})`, data: { scheme } })
      this.update({})
    }
  }

  /**
   * The state with the appearance the app's views get: what the app set with `Appearance.setColorScheme`, else what
   * its config pins on this platform, else the device's.
   */
  private withAppAppearance(state: Omit<SimState, 'appAppearance'>): SimState {
    const pinned = this.appColorScheme ?? this.app.userInterfaceStyle?.[state.device.platform] ?? 'automatic'
    return { ...state, appAppearance: pinned === 'automatic' ? state.appearance : pinned }
  }

  private update(change: Partial<SimState>): void {
    this.state = this.withAppAppearance({ ...this.state, ...change })
    try {
      const stored: Stored = {
        deviceId: this.state.device.id,
        orientation: this.state.orientation,
        appearance: this.state.appearance,
        sizes: this.sizes,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stored))
    } catch {
      // Storage blocked: the state lasts until the tab closes.
    }
    this.emit()
  }

  private emit(): void {
    this.listeners.forEach((listener) => listener())
  }
}

/** What a dialog is, in a few words: `Alert "Delete?"`, `Permission prompt (camera)`. */
function dialogName(dialog: Dialog): string {
  switch (dialog.kind) {
    case 'alert':
      return `Alert "${dialog.title}"`
    case 'action-sheet':
      return dialog.title === undefined ? 'Action sheet' : `Action sheet "${dialog.title}"`
    case 'permission':
      return `Permission prompt (${dialog.permission})`
    case 'biometric':
      return 'Biometric prompt'
    case 'store-review':
      return 'Review prompt'
    case 'share':
      return 'Share sheet'
    case 'compose':
      return dialog.channel === 'sms' ? 'Message composer' : 'Mail composer'
    case 'photo-picker':
      return 'Photo picker'
    case 'camera':
      return 'Camera'
  }
}

/** A dialog without its bulk: the picker's photos and the camera's feeds are many kilobytes of images. */
function dialogData(dialog: Dialog): unknown {
  if (dialog.kind === 'photo-picker') {
    return { ...dialog, photos: dialog.photos.length, albums: dialog.albums.map((album) => album.title) }
  }
  if (dialog.kind === 'camera') {
    return { kind: dialog.kind, facing: dialog.facing }
  }
  return dialog
}

/** The answer in words: the button's text where the dialog has buttons. */
function dialogAnswer(dialog: Dialog, result: DialogResult): string {
  if (result.button === -1) {
    return 'closed by a new run'
  }
  switch (dialog.kind) {
    case 'alert':
    case 'action-sheet':
      return dialog.buttons[result.button]?.text ?? `button ${result.button}`
    case 'permission':
      return ['Don’t allow', 'Allow', 'Allow once'][result.button] ?? `button ${result.button}`
    case 'biometric':
      return ['match', 'no match', 'cancel'][result.button] ?? `button ${result.button}`
    case 'photo-picker':
      return result.button === 1 ? `picked ${result.selected?.length ?? 0}` : 'cancelled'
    case 'camera':
      return result.button === 1 ? 'photo taken' : 'cancelled'
    default:
      return result.button === 0 ? 'dismissed' : `button ${result.button}`
  }
}

function readStored(): Stored | null {
  return readJson<Stored>(STORAGE_KEY)
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw === null ? null : (JSON.parse(raw) as T)
  } catch {
    return null
  }
}
