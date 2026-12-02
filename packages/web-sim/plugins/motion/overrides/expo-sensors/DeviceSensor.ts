import { PermissionStatus, type PermissionResponse } from 'expo'
import { getPermission, getState, plugin, realNow, requestPermission, sessionValue } from 'web-sim/runtime'
import {
  accelerometer,
  altitude,
  deviceMotion,
  gyroscope,
  magnetometer,
  magnetometerUncalibrated,
  type Phone,
} from '../../sensors.ts'
import { INITIAL_MOTION, type MotionState } from '../../state.ts'

export { PermissionStatus }

type Listener<M> = (event: M) => void
type Subscription = { remove: () => void }

const DEFAULT_INTERVAL_MS = 100
const MIN_INTERVAL_MS = 10

const motion = () => plugin<MotionState>('motion', INITIAL_MOTION)

/** Seconds since the simulated phone booted, as the sensors stamp their readings. Shared with expo-device. */
function uptime(): number {
  const boot = sessionValue('expo-device:boot', () => Date.now() - Math.round((2 + Math.random() * 3) * 86_400_000))
  return (Date.now() - boot) / 1000
}

function phone(): Phone {
  const { device, orientation } = getState()
  return { platform: device.platform, orientation }
}

/** What a reading is made from: the motion panel's state, the phone, the time, and the sensor's own start. */
type Moment = { state: MotionState; phone: Phone; now: number; intervalMs: number; startAltitude: number }

/** Each sensor's reading, by the event its native module sends, as that module shapes it on each platform. */
const READINGS: Record<string, (moment: Moment) => Record<string, unknown>> = {
  accelerometerDidUpdate: ({ state, phone, now }) => ({ ...accelerometer(state, phone, now), timestamp: uptime() }),
  gyroscopeDidUpdate: ({ state, phone, now }) => ({ ...gyroscope(state, phone, now), timestamp: uptime() }),
  magnetometerDidUpdate: ({ state, phone }) => ({ ...magnetometer(state, phone), timestamp: uptime() }),
  magnetometerUncalibratedDidUpdate: ({ state, phone }) => ({ ...magnetometerUncalibrated(state, phone), timestamp: uptime() }),
  deviceMotionDidUpdate: ({ state, phone, now, intervalMs }) => {
    const timestamp = uptime()
    const ios = phone.platform === 'ios'
    const reading = deviceMotion(state, phone, now)
    return {
      acceleration: { ...reading.acceleration, timestamp },
      accelerationIncludingGravity: { ...reading.accelerationIncludingGravity, timestamp },
      rotation: { ...reading.rotation, timestamp },
      rotationRate: { ...reading.rotationRate, timestamp },
      // iOS gives the interval in seconds, Android in milliseconds.
      interval: ios ? intervalMs / 1000 : intervalMs,
      // `DeviceMotionOrientation`: iOS calls the cutout-left landscape LeftLandscape, Android ROTATION_90.
      orientation: phone.orientation === 'portrait' ? 0 : ios ? -90 : 90,
    }
  },
  // iOS adds the altitude gained since updates began.
  barometerDidUpdate: ({ state, phone, startAltitude }) => ({
    pressure: state.pressure,
    ...(phone.platform === 'ios' ? { relativeAltitude: altitude(state.pressure) - startAltitude } : {}),
    timestamp: uptime(),
  }),
  lightSensorDidUpdate: ({ state }) => ({ illuminance: state.lux, timestamp: uptime() }),
}

/** Sensors the platform has. iOS gives apps no ambient light sensor. */
function available(eventName: string): boolean {
  return eventName in READINGS && !(eventName === 'lightSensorDidUpdate' && getState().device.platform === 'ios')
}

/**
 * A sensor of the simulated phone, reading the motion panel: how the phone is held, shakes and walks, the air
 * pressure and the light. Listeners share one timer per sensor, at the interval `setUpdateInterval` sets, and each
 * reading follows the phone's orientation as the shell rotates it.
 */
export default class DeviceSensor<Measurement> {
  _nativeModule: unknown
  _nativeEventName: string
  private listeners = new Set<Listener<Measurement>>()
  private intervalMs = DEFAULT_INTERVAL_MS
  private timer: ReturnType<typeof setInterval> | null = null
  private startAltitude = 0

  constructor(nativeSensorModule: unknown, nativeEventName: string) {
    this._nativeModule = nativeSensorModule
    this._nativeEventName = nativeEventName
  }

  addListener(listener: Listener<Measurement>): Subscription {
    this.listeners.add(listener)
    this.start()
    return { remove: () => this.removeListener(listener) }
  }

  hasListeners(): boolean {
    return this.listeners.size > 0
  }

  getListenerCount(): number {
    return this.listeners.size
  }

  removeAllListeners(): void {
    this.listeners.clear()
    this.stop()
  }

  removeSubscription(subscription: Subscription): void {
    subscription.remove()
  }

  setUpdateInterval(intervalMs: number): void {
    this.intervalMs = Math.max(MIN_INTERVAL_MS, intervalMs)
    if (this.timer !== null) {
      this.stop()
      this.start()
    }
  }

  async isAvailableAsync(): Promise<boolean> {
    return available(this._nativeEventName)
  }

  /** iOS asks for motion access for device motion; the raw sensors need no permission. */
  async getPermissionsAsync(): Promise<PermissionResponse> {
    return this.needsPermission() ? (getPermission('motion') as PermissionResponse) : granted()
  }

  async requestPermissionsAsync(): Promise<PermissionResponse> {
    return this.needsPermission() ? ((await requestPermission('motion')) as PermissionResponse) : granted()
  }

  private needsPermission(): boolean {
    return this._nativeEventName === 'deviceMotionDidUpdate' && getState().device.platform === 'ios'
  }

  private removeListener(listener: Listener<Measurement>): void {
    this.listeners.delete(listener)
    if (this.listeners.size === 0) {
      this.stop()
    }
  }

  private start(): void {
    const read = READINGS[this._nativeEventName]
    if (this.timer !== null || read === undefined || !available(this._nativeEventName)) {
      return
    }
    this.startAltitude = altitude(motion().get().pressure)
    this.timer = setInterval(() => {
      const moment = { state: motion().get(), phone: phone(), now: realNow(), intervalMs: this.intervalMs, startAltitude: this.startAltitude }
      const reading = read(moment) as Measurement
      this.listeners.forEach((listener) => listener(reading))
    }, this.intervalMs)
  }

  private stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer)
      this.timer = null
    }
  }
}

function granted(): PermissionResponse {
  return { status: PermissionStatus.GRANTED, granted: true, canAskAgain: true, expires: 'never' }
}
