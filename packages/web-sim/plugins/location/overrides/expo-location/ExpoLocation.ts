import { CodedError } from 'expo'
import { getPermission, permissionResponse, platform, type PermissionResponse, plugin, realNow, requestPermission } from 'web-sim/runtime'
import { distance } from '../../geo.ts'
import { type Place, PLACES } from '../../places.ts'
import { currentPosition, INITIAL_LOCATION, type LocationState } from '../../state.ts'
// @ts-expect-error Resolved inside the package: its web event emitter, which the module's subscribers listen to.
import { LocationEventEmitter } from './LocationEventEmitter'

const location = () => plugin<LocationState>('location', INITIAL_LOCATION)

/** How far reverse geocoding looks for a preset place. */
const GEOCODE_RADIUS = 100_000

type Watches = Map<number, () => void>

/** Each watch's teardown, kept on the app's window so a second copy of this module sees them. */
function watches(): Watches {
  const holder = window as unknown as { __webSimLocationWatches?: Watches }
  holder.__webSimLocationWatches ??= new Map()
  return holder.__webSimLocationWatches
}

function removeWatch(watchId: number) {
  watches().get(watchId)?.()
  watches().delete(watchId)
}

function report(state: LocationState, age = 0) {
  const position = currentPosition(state, platform())
  const ios = platform() === 'ios'
  const moving = position.speed > 0
  return {
    coords: {
      latitude: position.latitude,
      longitude: position.longitude,
      altitude: position.altitude,
      accuracy: position.accuracy,
      altitudeAccuracy: ios ? 10 : 1,
      // iOS has no course or speed while still: it reports -1 for both.
      heading: ios && !moving ? -1 : position.heading,
      speed: ios && !moving ? -1 : position.speed,
    },
    timestamp: Date.now() - age,
    ...(platform() === 'android' && { mocked: false }),
  }
}

function heading(state: LocationState) {
  const { heading } = currentPosition(state, platform())
  return { trueHeading: heading, magHeading: heading, accuracy: 3 }
}

function ensureAvailable() {
  if (!location().get().servicesEnabled) {
    throw platform() === 'ios'
      ? new CodedError('ERR_LOCATION_SERVICES_DISABLED', 'Location services are disabled')
      : new CodedError('ERR_LOCATION_SETTINGS_UNSATISFIED', 'Location request failed due to unsatisfied device settings')
  }
  if (getPermission('location').status !== 'granted') {
    throw new CodedError('ERR_LOCATION_UNAUTHORIZED', 'Not authorized to use location services')
  }
}

/** Whether a watch may hear a fix now: services on and permission held, as when it began. */
function canReport(state: LocationState) {
  return state.servicesEnabled && getPermission('location').status === 'granted'
}

function details(foreground: PermissionResponse, background: PermissionResponse) {
  return platform() === 'ios'
    ? { ios: { scope: background.granted ? 'always' : foreground.granted ? 'whenInUse' : 'none', accuracy: 'full' } }
    : { android: { accuracy: foreground.granted ? 'fine' : 'none' } }
}

function foregroundResponse() {
  const foreground = getPermission('location')
  return { ...foreground, ...details(foreground, getPermission('location-background')) }
}

function backgroundResponse() {
  const background = getPermission('location-background')
  return { ...background, ...details(getPermission('location'), background) }
}

function address(place: Place) {
  const street = [place.streetNumber, place.street].filter(Boolean).join(' ')
  return {
    name: platform() === 'ios' ? place.name : street || place.name,
    streetNumber: place.streetNumber,
    street: place.street,
    district: place.district,
    city: place.city,
    subregion: place.subregion,
    region: place.region,
    postalCode: place.postalCode,
    country: place.country,
    isoCountryCode: place.isoCountryCode,
    timezone: platform() === 'ios' ? place.timezone : null,
    formattedAddress: platform() === 'android' ? [street, `${place.city}, ${place.region} ${place.postalCode ?? ''}`.trim(), place.country].filter(Boolean).join(', ') : null,
  }
}

type WatchOptions = { timeInterval?: number; distanceInterval?: number }

/**
 * `expo-location` on the simulated phone: the location panel's position, which its routes move; its services
 * switch; permissions from the simulator; and geocoding from the panel's preset places.
 */
export default {
  async getProviderStatusAsync() {
    const enabled = location().get().servicesEnabled
    return {
      locationServicesEnabled: enabled,
      backgroundModeEnabled: getPermission('location-background').granted,
      ...(platform() === 'android' && { gpsAvailable: enabled, networkAvailable: enabled, passiveAvailable: true }),
    }
  },
  async hasServicesEnabledAsync() {
    return location().get().servicesEnabled
  },
  async enableNetworkProviderAsync() {},

  async getLastKnownPositionAsync(options: { maxAge?: number } = {}) {
    ensureAvailable()
    const last = report(location().get(), 30_000)
    return options.maxAge !== undefined && options.maxAge < 30_000 ? null : last
  },
  async getCurrentPositionAsync() {
    ensureAvailable()
    return report(location().get())
  },
  /**
   * Reports at once, then as the position moves at least `distanceInterval` metres. Android's fused provider also
   * keeps reporting every `timeInterval` (default 5 s) and never more often; iOS has no time interval.
   */
  async watchPositionImplAsync(watchId: number, options: WatchOptions = {}) {
    ensureAvailable()
    const android = platform() === 'android'
    const minDistance = options.distanceInterval ?? 0
    const interval = Math.max(options.timeInterval ?? 5000, android ? 1000 : 0)
    let last = { at: 0, position: currentPosition(location().get(), platform()) }
    const emit = (state: LocationState) => {
      last = { at: realNow(), position: currentPosition(state, platform()) }
      LocationEventEmitter.emit('Expo.locationChanged', { watchId, location: report(state) })
    }
    const first = setTimeout(() => emit(location().get()), 0)
    const stopWatching = location().watch((next) => {
      const position = currentPosition(next, platform())
      const moved = JSON.stringify(position) !== JSON.stringify(last.position) && distance(last.position, position) >= minDistance
      const waited = !android || realNow() - last.at >= interval
      if (canReport(next) && moved && waited) {
        emit(next)
      }
    })
    const repeat = android ? setInterval(() => canReport(location().get()) && realNow() - last.at >= interval && emit(location().get()), interval) : undefined
    removeWatch(watchId)
    watches().set(watchId, () => {
      clearTimeout(first)
      clearInterval(repeat)
      stopWatching()
    })
    return watchId
  },
  async removeWatchAsync(watchId: number) {
    removeWatch(watchId)
  },
  /** The compass follows the position's heading: at once, then as it turns. */
  async watchDeviceHeading(headingId: number) {
    const emit = (state: LocationState) => LocationEventEmitter.emit('Expo.headingChanged', { watchId: headingId, heading: heading(state) })
    const first = setTimeout(() => emit(location().get()), 0)
    const stopWatching = location().watch((next, previous) => {
      if (currentPosition(next, platform()).heading !== currentPosition(previous, platform()).heading) {
        emit(next)
      }
    })
    removeWatch(headingId)
    watches().set(headingId, () => {
      clearTimeout(first)
      stopWatching()
    })
  },

  async geocodeAsync(query: string) {
    const words = query.toLowerCase().split(/[\s,]+/).filter((word) => word.length > 2)
    const match = PLACES.find((place) => {
      const text = [place.name, place.street, place.city, place.region, place.country, place.postalCode].join(' ').toLowerCase()
      return words.length > 0 && words.every((word) => text.includes(word))
    })
    return match === undefined ? [] : [{ latitude: match.latitude, longitude: match.longitude, altitude: match.altitude, accuracy: 50 }]
  },
  /** The nearest of the panel's preset places, within 100 km. */
  async reverseGeocodeAsync(point: { latitude: number; longitude: number }) {
    const nearest = [...PLACES].sort((a, b) => distance(a, point) - distance(b, point))[0]
    return distance(nearest, point) < GEOCODE_RADIUS ? [address(nearest)] : []
  },

  async getForegroundPermissionsAsync() {
    return foregroundResponse()
  },
  async requestForegroundPermissionsAsync() {
    await requestPermission('location')
    return foregroundResponse()
  },
  async getBackgroundPermissionsAsync() {
    return backgroundResponse()
  },
  async requestBackgroundPermissionsAsync() {
    // Background location is asked for once the app has it in the foreground.
    const foreground = await requestPermission('location')
    if (!foreground.granted) {
      return { ...permissionResponse('denied'), ...details(foreground, permissionResponse('denied')) }
    }
    await requestPermission('location-background')
    return backgroundResponse()
  },

  async getMotionActivityPermissionsAsync() {
    return getPermission('motion')
  },
  async requestMotionActivityPermissionsAsync() {
    return requestPermission('motion')
  },
  async watchMotionActivityImplAsync() {},

  async startLocationUpdatesAsync() {},
  async stopLocationUpdatesAsync() {},
  async hasStartedLocationUpdatesAsync() {
    return false
  },
  async startGeofencingAsync() {},
  async stopGeofencingAsync() {},
  async hasStartedGeofencingAsync() {
    return false
  },
}
