import { PermissionStatus, type PermissionResponse } from 'expo'
import { getPermission, getState, requestPermission, sessionValue, type SimState } from 'web-sim/runtime'

export { PermissionStatus }

type Listener<M> = (event: M) => void
type Subscription = { remove: () => void }
type Vector = { x: number; y: number; z: number }

const GRAVITY = 9.80665
/** How far back from upright the phone leans in the hand. */
const TILT = (20 * Math.PI) / 180
const DEFAULT_INTERVAL_MS = 100
const MIN_INTERVAL_MS = 10

/** Seconds since the simulated phone booted, as the sensors stamp their readings. Shared with expo-device. */
function uptime(): number {
  const boot = sessionValue('expo-device:boot', () => Date.now() - Math.round((2 + Math.random() * 3) * 86_400_000))
  return (Date.now() - boot) / 1000
}

function noise(amount: number): number {
  return (Math.random() + Math.random() + Math.random() - 1.5) * amount
}

function jitter(vector: Vector, amount: number): Vector {
  return { x: vector.x + noise(amount), y: vector.y + noise(amount), z: vector.z + noise(amount) }
}

/**
 * A vector fixed in the world, in the phone's axes. The phone is upright in front of the user, leaning back, so in
 * portrait the ground is down its y axis. In landscape the phone is turned a quarter anticlockwise (the cutout on
 * the left), which turns the world a quarter clockwise in its axes.
 */
function inDevice(portrait: Vector, state: SimState): Vector {
  return state.orientation === 'portrait' ? portrait : { x: portrait.y, y: -portrait.x, z: portrait.z }
}

/** Which way the ground is, in the phone's axes, as a unit vector. */
function down(state: SimState): Vector {
  return inDevice({ x: 0, y: -Math.cos(TILT), z: -Math.sin(TILT) }, state)
}

/** The Earth's field in microtesla, mid-latitude, with the phone facing roughly north-west. */
function magneticField(state: SimState): Vector {
  return inDevice({ x: -6.2, y: 19.4, z: -38.7 }, state)
}

function basePressure(): number {
  return sessionValue('expo-sensors:pressure', () => 1008 + Math.random() * 10)
}

type Reading = (state: SimState, intervalMs: number) => Record<string, unknown>

/** Each sensor's reading, by the event its native module sends, as that module shapes it on each platform. */
const READINGS: Record<string, Reading> = {
  // iOS reports the acceleration gravity causes, in g; Android the force holding the phone up, so the opposite sign.
  accelerometerDidUpdate: (state) => {
    const ground = down(state)
    const sign = state.device.platform === 'ios' ? 1 : -1
    return { ...jitter({ x: sign * ground.x, y: sign * ground.y, z: sign * ground.z }, 0.004), timestamp: uptime() }
  },
  gyroscopeDidUpdate: () => ({ ...jitter({ x: 0, y: 0, z: 0 }, 0.004), timestamp: uptime() }),
  magnetometerDidUpdate: (state) => ({ ...jitter(magneticField(state), 0.35), timestamp: uptime() }),
  magnetometerUncalibratedDidUpdate: (state) => {
    const field = magneticField(state)
    return { ...jitter({ x: field.x + 41.3, y: field.y - 12.8, z: field.z + 25.1 }, 0.5), timestamp: uptime() }
  },
  deviceMotionDidUpdate: (state, intervalMs) => {
    const timestamp = uptime()
    const ground = down(state)
    const ios = state.device.platform === 'ios'
    // Both platforms' modules report gravity's acceleration here, in m/s².
    const gravity = jitter({ x: ground.x * GRAVITY, y: ground.y * GRAVITY, z: ground.z * GRAVITY }, 0.03)
    const pitch = Math.asin(-ground.y)
    const roll = Math.atan2(-ground.x, -ground.z)
    return {
      acceleration: { ...jitter({ x: 0, y: 0, z: 0 }, 0.02), timestamp },
      accelerationIncludingGravity: { ...gravity, timestamp },
      rotation: { alpha: 0.61 + noise(0.002), beta: pitch + noise(0.002), gamma: roll + noise(0.002), timestamp },
      rotationRate: { alpha: noise(0.25), beta: noise(0.25), gamma: noise(0.25), timestamp },
      // iOS gives the interval in seconds, Android in milliseconds.
      interval: ios ? intervalMs / 1000 : intervalMs,
      // `DeviceMotionOrientation`: iOS calls the cutout-left landscape LeftLandscape, Android ROTATION_90.
      orientation: state.orientation === 'portrait' ? 0 : ios ? -90 : 90,
    }
  },
  barometerDidUpdate: (state) => ({
    pressure: basePressure() + noise(0.02),
    ...(state.device.platform === 'ios' ? { relativeAltitude: noise(0.05) } : {}),
    timestamp: uptime(),
  }),
  lightSensorDidUpdate: () => ({ illuminance: 320 + noise(6), timestamp: uptime() }),
}

/** Sensors the platform has. iOS gives apps no ambient light sensor. */
function available(eventName: string): boolean {
  return eventName in READINGS && !(eventName === 'lightSensorDidUpdate' && getState().device.platform === 'ios')
}

/**
 * A sensor of the simulated phone. Listeners share one timer per sensor, at the interval `setUpdateInterval` sets,
 * and each reading follows the phone's orientation as the shell rotates it.
 */
export default class DeviceSensor<Measurement> {
  _nativeModule: unknown
  _nativeEventName: string
  private listeners = new Set<Listener<Measurement>>()
  private intervalMs = DEFAULT_INTERVAL_MS
  private timer: ReturnType<typeof setInterval> | null = null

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
    this.timer = setInterval(() => {
      const reading = read(getState(), this.intervalMs) as Measurement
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
