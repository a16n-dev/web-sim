import type { MotionState } from './state.ts'

/**
 * What each sensor reads for the motion panel's state at a moment, shared by the `expo-sensors` override and the
 * panel's live readings. Pure: the same state, platform, orientation and time give the same reading.
 */

export type Vector = { x: number; y: number; z: number }
export type Phone = { platform: 'ios' | 'android'; orientation: 'portrait' | 'landscape' }

export const GRAVITY = 9.80665
const RAD = Math.PI / 180

/** A shake: a few hundred ms of strong side-to-side acceleration. */
export const SHAKE_MS = 600
const SHAKE_HZ = 6
const SHAKE_G = 2.5
/** A walk: two steps a second, each a bob of the phone. */
export const STEPS_PER_SECOND = 2
const BOB_G = 0.25

/** The Earth's field in microtesla at mid-northern latitudes, in world axes (x east, y magnetic north, z up). */
const EARTH_FIELD: Vector = { x: 0, y: 19.4, z: -38.7 }
/** A fixed hard-iron offset in the uncalibrated magnetometer. */
const HARD_IRON: Vector = { x: 41.3, y: -12.8, z: 25.1 }

const add = (a: Vector, b: Vector): Vector => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const scale = (a: Vector, k: number): Vector => ({ x: a.x * k, y: a.y * k, z: a.z * k })
const ZERO: Vector = { x: 0, y: 0, z: 0 }

/**
 * A vector in world axes, in the phone's axes (x right, y up the screen, z out of it). The pose turns the phone by
 * yaw about the vertical, then pitch about its x axis, then roll about its y axis, as Core Motion's attitude. In
 * landscape the shell has turned the phone a quarter anticlockwise (the cutout on the left) on top of that.
 */
function inPhone(world: Vector, state: MotionState, phone: Phone): Vector {
  const [yaw, pitch, roll] = [state.yaw * RAD, state.pitch * RAD, state.roll * RAD]
  // Undo the yaw.
  const a = { x: world.x * Math.cos(yaw) - world.y * Math.sin(yaw), y: world.x * Math.sin(yaw) + world.y * Math.cos(yaw), z: world.z }
  // Undo the pitch.
  const b = { x: a.x, y: a.y * Math.cos(pitch) + a.z * Math.sin(pitch), z: -a.y * Math.sin(pitch) + a.z * Math.cos(pitch) }
  // Undo the roll.
  const c = { x: b.x * Math.cos(roll) - b.z * Math.sin(roll), y: b.y, z: b.x * Math.sin(roll) + b.z * Math.cos(roll) }
  return phone.orientation === 'portrait' ? c : { x: c.y, y: -c.x, z: c.z }
}

/** Which way the ground is, in the phone's axes, as a unit vector. */
function down(state: MotionState, phone: Phone): Vector {
  return inPhone({ x: 0, y: 0, z: -1 }, state, phone)
}

const shaking = (state: MotionState, now: number) => now < state.shakeUntil
const walking = (state: MotionState, now: number) => now < state.walkUntil

/** The acceleration the user gives the phone, in m/s² in its axes: a shake side to side, a walk's bob. */
function userAcceleration(state: MotionState, phone: Phone, now: number): Vector {
  let acceleration = ZERO
  if (shaking(state, now)) {
    const side = Math.sin(2 * Math.PI * SHAKE_HZ * ((now % 1000) / 1000)) * SHAKE_G * GRAVITY
    acceleration = add(acceleration, phone.orientation === 'portrait' ? { x: side, y: 0, z: 0 } : { x: 0, y: -side, z: 0 })
  }
  if (walking(state, now)) {
    const bob = Math.sin(2 * Math.PI * STEPS_PER_SECOND * ((now % 1000) / 1000)) * BOB_G * GRAVITY
    acceleration = add(acceleration, inPhone({ x: 0, y: 0, z: bob }, state, phone))
  }
  return acceleration
}

/** Rotation rate in rad/s in the phone's axes: a shake twists it about its long axis. */
export function gyroscope(state: MotionState, phone: Phone, now: number): Vector {
  if (!shaking(state, now)) {
    return ZERO
  }
  const twist = Math.cos(2 * Math.PI * SHAKE_HZ * ((now % 1000) / 1000)) * 6
  return phone.orientation === 'portrait' ? { x: 0, y: twist, z: 0 } : { x: twist, y: 0, z: 0 }
}

/**
 * The accelerometer in g. Android reports the force holding the phone up (+1 on z lying face up); iOS the opposite
 * sign.
 */
export function accelerometer(state: MotionState, phone: Phone, now: number): Vector {
  const proper = add(scale(userAcceleration(state, phone, now), 1 / GRAVITY), scale(down(state, phone), -1))
  return phone.platform === 'ios' ? scale(proper, -1) : proper
}

/** The Earth's field in µT in the phone's axes, turning with the yaw. */
export function magnetometer(state: MotionState, phone: Phone): Vector {
  return inPhone(EARTH_FIELD, state, phone)
}

export function magnetometerUncalibrated(state: MotionState, phone: Phone): Vector {
  return add(magnetometer(state, phone), HARD_IRON)
}

/** Device motion: gravity's acceleration and the user's in m/s², the attitude in radians, the rotation rate in deg/s. */
export function deviceMotion(state: MotionState, phone: Phone, now: number) {
  const ground = down(state, phone)
  const user = userAcceleration(state, phone, now)
  const rate = gyroscope(state, phone, now)
  return {
    acceleration: user,
    accelerationIncludingGravity: add(scale(ground, GRAVITY), user),
    rotation: {
      alpha: (((360 - state.yaw) % 360) + 360) % 360 * RAD,
      beta: Math.asin(Math.max(-1, Math.min(1, -ground.y))),
      gamma: Math.atan2(ground.x, -ground.z),
    },
    rotationRate: { alpha: rate.x / RAD, beta: rate.y / RAD, gamma: rate.z / RAD },
  }
}

/** Metres above sea level for a pressure, by the standard atmosphere. */
export function altitude(pressure: number): number {
  return 44_330 * (1 - (pressure / 1013.25) ** 0.1903)
}
