import type {
  AppInfo,
  Dialog,
  DialogResult,
  HapticKind,
  PermissionKind,
  PermissionStatus,
  SimHost,
  SimNotification,
  SimState,
  StatusBarStyle,
} from '../../runtime/index.ts'
import type { Appearance, Device, Orientation } from '../../devices/types.ts'
import type { ShellPlugin } from '../../plugin/types.ts'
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

export type StatusBarState = { style: StatusBarStyle; hidden: boolean }

export type QueuedDialog = { id: number; dialog: Dialog; resolve: (result: DialogResult) => void }

export type QueuedNotification = SimNotification & { key: number; resolve: (tapped: boolean) => void }

/**
 * The system UI the shell draws over the app. A new object on every change, so React sees it change.
 */
export type SystemUi = {
  dialogs: QueuedDialog[]
  splash: { visible: boolean; fadeMs: number }
  /** The latest haptic, which the shell shows as a buzz of the device. */
  haptic: { kind: HapticKind; id: number } | null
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
  private statusBar: StatusBarState = { style: 'auto', hidden: false }
  private ui: SystemUi
  private nextId = 1
  private sizes: Record<string, Size>
  private splashPrevented = false

  readonly devices: Device[]
  readonly app: AppInfo
  readonly plugins: PluginStore

  constructor(devices: Device[], defaultDeviceId: string, app: AppInfo, plugins: ShellPlugin[] = []) {
    this.devices = devices
    this.app = app
    this.ui = {
      dialogs: [],
      splash: { visible: false, fadeMs: 0 },
      haptic: null,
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
    this.state = {
      device: this.sized(device),
      orientation: stored?.orientation ?? 'portrait',
      appearance: stored?.appearance ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
    }
    this.plugins = new PluginStore(plugins, app.slug, () => this.state, (kind, result) => this.answerDialogs(kind, result))
    // With the permissions plugin, its state is the permissions: its panel and the CLI change them too.
    if (this.plugins.get(PERMISSIONS) !== undefined) {
      this.ui.permissions = this.plugins.get(PERMISSIONS) as SystemUi['permissions']
      this.plugins.subscribe(PERMISSIONS, () => this.setUi({ permissions: this.plugins.get(PERMISSIONS) as SystemUi['permissions'] }))
    }
  }

  getState = (): SimState => this.state

  getStatusBar = (): StatusBarState => this.statusBar

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  setStatusBar = (update: { style?: StatusBarStyle; hidden?: boolean }): void => {
    const next = { style: update.style ?? this.statusBar.style, hidden: update.hidden ?? this.statusBar.hidden }
    if (next.style !== this.statusBar.style || next.hidden !== this.statusBar.hidden) {
      this.statusBar = next
      this.emit()
    }
  }

  getUi = (): SystemUi => this.ui

  /**
   * A new app run: the status bar as the OS draws it, the splash screen up, and no dialogs or banners left from the
   * last run.
   */
  startRun(): void {
    this.ui.dialogs.forEach((queued) => queued.resolve({ button: -1 }))
    this.ui.notifications.forEach((queued) => queued.resolve(false))
    this.statusBar = { style: 'auto', hidden: false }
    this.splashPrevented = false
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
    this.setUi({ orientationLock: lock })
    if (lock !== null && lock !== this.state.orientation) {
      this.setOrientation(lock)
    }
  }

  getOrientationLock = (): Orientation | null => this.ui.orientationLock

  setNavigationBar = (update: { style?: StatusBarStyle; hidden?: boolean }): void => {
    this.setUi({ navigationBar: { ...this.ui.navigationBar, ...update } })
  }

  getNavigationBar = (): { style: StatusBarStyle; hidden: boolean } => this.ui.navigationBar
  showDialog = (dialog: Dialog): Promise<DialogResult> =>
    new Promise((resolve) => {
      const queued: QueuedDialog = { id: this.nextId++, dialog, resolve }
      this.setUi({ dialogs: [...this.ui.dialogs, queued] })
    })

  respondToDialog(id: number, result: DialogResult): void {
    const queued = this.ui.dialogs.find((candidate) => candidate.id === id)
    if (queued !== undefined) {
      this.setUi({ dialogs: this.ui.dialogs.filter((candidate) => candidate !== queued) })
      queued.resolve(result)
    }
  }

  /** Answers every open dialog of a kind with `result`, as if the user had. Returns how many it answered. */
  answerDialogs(kind: Dialog['kind'], result: DialogResult): number {
    const open = this.ui.dialogs.filter((queued) => queued.dialog.kind === kind)
    open.forEach((queued) => this.respondToDialog(queued.id, result))
    return open.length
  }

  haptic = (kind: HapticKind): void => {
    this.setUi({ haptic: { kind, id: this.nextId++ } })
  }

  getPermission = (kind: PermissionKind): PermissionStatus => this.ui.permissions[kind] ?? 'undetermined'

  setPermission = (kind: PermissionKind, status: PermissionStatus): void => {
    if (this.plugins.get(PERMISSIONS) !== undefined) {
      this.plugins.set(PERMISSIONS, { [kind]: status })
    } else {
      this.setUi({ permissions: { ...this.ui.permissions, [kind]: status } })
    }
  }

  resetPermissions(): void {
    if (this.plugins.get(PERMISSIONS) !== undefined) {
      this.plugins.reset(PERMISSIONS)
    } else {
      this.setUi({ permissions: {} })
    }
  }

  notify = (notification: SimNotification): Promise<boolean> =>
    new Promise((resolve) => {
      const queued: QueuedNotification = { ...notification, key: this.nextId++, resolve }
      this.setUi({ notifications: [...this.ui.notifications, queued] })
    })

  dismissNotification(key: number, tapped: boolean): void {
    const queued = this.ui.notifications.find((candidate) => candidate.key === key)
    if (queued !== undefined) {
      this.setUi({ notifications: this.ui.notifications.filter((candidate) => candidate !== queued) })
      queued.resolve(tapped)
    }
  }

  preventAutoHideSplash = (): void => {
    this.splashPrevented = true
  }

  hideSplash = (options?: { fade?: boolean; duration?: number }): void => {
    if (this.ui.splash.visible) {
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

  setDevice(id: string): void {
    const device = this.devices.find((candidate) => candidate.id === id)
    if (device !== undefined && device.id !== this.state.device.id) {
      this.update({ device: this.sized(device) })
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
  setScreenSize(size: Size): Size {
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
      this.update({ device: { ...device, screen: clamped } })
    }
    return clamped
  }

  setOrientation(orientation: Orientation): void {
    this.update({ orientation })
  }

  setAppearance(appearance: Appearance): void {
    this.update({ appearance })
  }

  private update(change: Partial<SimState>): void {
    this.state = { ...this.state, ...change }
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
