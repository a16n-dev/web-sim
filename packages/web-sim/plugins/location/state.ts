import type { Coordinates } from './geo.ts'
import { simulatorPlace } from './places.ts'

/** Where the phone is, what it reads in `coords`. */
export type Position = Coordinates & {
  /** Metres. */
  accuracy: number
  /** Metres above sea level. */
  altitude: number
  /** Degrees from true north: the course, and where the compass points. */
  heading: number
  /** Metres a second. */
  speed: number
}

/** A route the phone travels, a leg at a time. */
export type Route = {
  name: string
  points: Coordinates[]
  /** Metres a second. */
  speed: number
  loop: boolean
  /** Metres along the route so far. */
  travelled: number
  /** Metres from the first point to the last. */
  length: number
  paused: boolean
}

/** The phone's location, set in the panel. `expo-location` reports it, and its watches hear it move. */
export type LocationState = {
  servicesEnabled: boolean
  /** Null until set: where the platform's simulator puts the phone. */
  position: Position | null
  route: Route | null
}

export const INITIAL_LOCATION: LocationState = { servicesEnabled: true, position: null, route: null }

/** The accuracy a position fix reports, by platform, as the simulators do. */
export function defaultAccuracy(platform: 'ios' | 'android'): number {
  return platform === 'ios' ? 5 : 13.4
}

export function currentPosition(state: LocationState, platform: 'ios' | 'android'): Position {
  if (state.position !== null) {
    return state.position
  }
  const place = simulatorPlace(platform)
  return { latitude: place.latitude, longitude: place.longitude, altitude: place.altitude, accuracy: defaultAccuracy(platform), heading: 0, speed: 0 }
}
