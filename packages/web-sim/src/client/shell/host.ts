import type { SimHost, SimState, StatusBarStyle } from '../../runtime/index.ts'
import type { Appearance, Device, Orientation } from '../../devices/types.ts'

const STORAGE_KEY = 'web-sim:state'

type Stored = { deviceId: string; orientation: Orientation; appearance: Appearance }

export type StatusBarState = { style: StatusBarStyle; hidden: boolean }

/**
 * The simulator's state, kept by the shell and read by the app through `window.__webSimHost`. The device,
 * orientation and appearance survive reloads; the status bar is whatever the running app last asked for.
 */
export class HostStore implements SimHost {
  private listeners = new Set<() => void>()
  private state: SimState
  private statusBar: StatusBarState = { style: 'auto', hidden: false }

  readonly devices: Device[]

  constructor(devices: Device[], defaultDeviceId: string) {
    this.devices = devices
    const stored = readStored()
    const device =
      devices.find((candidate) => candidate.id === stored?.deviceId) ??
      devices.find((candidate) => candidate.id === defaultDeviceId) ??
      devices[0]
    this.state = {
      device,
      orientation: stored?.orientation ?? 'portrait',
      appearance: stored?.appearance ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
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

  /** A new app run starts with the status bar as the OS draws it. */
  resetStatusBar(): void {
    this.statusBar = { style: 'auto', hidden: false }
    this.emit()
  }

  setDevice(id: string): void {
    const device = this.devices.find((candidate) => candidate.id === id)
    if (device !== undefined && device !== this.state.device) {
      this.update({ device })
    }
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
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw === null ? null : (JSON.parse(raw) as Stored)
  } catch {
    return null
  }
}
