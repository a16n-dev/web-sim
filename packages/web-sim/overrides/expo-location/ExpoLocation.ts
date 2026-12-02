import { CodedError } from 'expo'
import { getPermission, permissionResponse, platform, type PermissionResponse, requestPermission } from 'web-sim/runtime'
// @ts-expect-error Resolved inside the package: its web event emitter, which the module's subscribers listen to.
import { LocationEventEmitter } from './LocationEventEmitter'

type Place = {
  latitude: number
  longitude: number
  altitude: number
  name: string
  streetNumber: string | null
  street: string | null
  district: string | null
  city: string
  subregion: string | null
  region: string
  postalCode: string | null
  country: string
  isoCountryCode: string
  timezone: string
}

/**
 * Where the platform simulators put the phone: Apple Park in Xcode's Simulator, Google's headquarters in the Android
 * emulator. Geocoding answers from these and a few well-known places.
 */
const PLACES: Place[] = [
  { latitude: 37.3349, longitude: -122.009, altitude: 25, name: 'Apple Park', streetNumber: '1', street: 'Apple Park Way', district: null, city: 'Cupertino', subregion: 'Santa Clara County', region: 'CA', postalCode: '95014', country: 'United States', isoCountryCode: 'US', timezone: 'America/Los_Angeles' },
  { latitude: 37.422, longitude: -122.0841, altitude: 5, name: 'Googleplex', streetNumber: '1600', street: 'Amphitheatre Parkway', district: null, city: 'Mountain View', subregion: 'Santa Clara County', region: 'CA', postalCode: '94043', country: 'United States', isoCountryCode: 'US', timezone: 'America/Los_Angeles' },
  { latitude: 37.7955, longitude: -122.3937, altitude: 4, name: 'Ferry Building', streetNumber: '1', street: 'Ferry Building', district: 'Embarcadero', city: 'San Francisco', subregion: 'San Francisco County', region: 'CA', postalCode: '94111', country: 'United States', isoCountryCode: 'US', timezone: 'America/Los_Angeles' },
  { latitude: 40.758, longitude: -73.9855, altitude: 15, name: 'Times Square', streetNumber: '1560', street: 'Broadway', district: 'Midtown', city: 'New York', subregion: 'New York County', region: 'NY', postalCode: '10036', country: 'United States', isoCountryCode: 'US', timezone: 'America/New_York' },
  { latitude: 51.5007, longitude: -0.1246, altitude: 10, name: 'Westminster', streetNumber: null, street: 'Bridge Street', district: 'Westminster', city: 'London', subregion: 'Greater London', region: 'England', postalCode: 'SW1A 0AA', country: 'United Kingdom', isoCountryCode: 'GB', timezone: 'Europe/London' },
  { latitude: 48.8584, longitude: 2.2945, altitude: 35, name: 'Tour Eiffel', streetNumber: '5', street: 'Avenue Anatole France', district: '7e Arrondissement', city: 'Paris', subregion: 'Paris', region: 'Île-de-France', postalCode: '75007', country: 'France', isoCountryCode: 'FR', timezone: 'Europe/Paris' },
  { latitude: 35.6586, longitude: 139.7454, altitude: 20, name: 'Tokyo Tower', streetNumber: '2-8', street: 'Shibakoen 4-chome', district: 'Minato', city: 'Tokyo', subregion: null, region: 'Tokyo', postalCode: '105-0011', country: 'Japan', isoCountryCode: 'JP', timezone: 'Asia/Tokyo' },
  { latitude: -33.8568, longitude: 151.2153, altitude: 5, name: 'Sydney Opera House', streetNumber: '2', street: 'Bennelong Point', district: null, city: 'Sydney', subregion: null, region: 'NSW', postalCode: '2000', country: 'Australia', isoCountryCode: 'AU', timezone: 'Australia/Sydney' },
]

type Watches = Map<number, ReturnType<typeof setInterval>>

/** Android's repeating updates, kept on the window so a second copy of this module sees them. */
function watches(): Watches {
  const holder = window as unknown as { __webSimLocationWatches?: Watches }
  holder.__webSimLocationWatches ??= new Map()
  return holder.__webSimLocationWatches
}

function home(): Place {
  return platform() === 'ios' ? PLACES[0] : PLACES[1]
}

function position(age = 0) {
  const place = home()
  const ios = platform() === 'ios'
  return {
    coords: {
      latitude: place.latitude,
      longitude: place.longitude,
      altitude: place.altitude,
      accuracy: ios ? 5 : 13.4,
      altitudeAccuracy: ios ? 10 : 1,
      heading: ios ? -1 : 0,
      speed: ios ? -1 : 0,
    },
    timestamp: Date.now() - age,
    ...(platform() === 'android' && { mocked: false }),
  }
}

function ensureForeground() {
  if (getPermission('location').status !== 'granted') {
    throw new CodedError('ERR_LOCATION_UNAUTHORIZED', 'Not authorized to use location services')
  }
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

function distance(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }): number {
  const rad = Math.PI / 180
  const dLat = (b.latitude - a.latitude) * rad
  const dLon = (b.longitude - a.longitude) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLon / 2) ** 2
  return 12_742_000 * Math.asin(Math.sqrt(h))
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

/**
 * `expo-location` on the simulated phone: a fixed position where the platform's simulator puts it, permissions from
 * the simulator, and geocoding from a small table of places.
 */
export default {
  async getProviderStatusAsync() {
    return {
      locationServicesEnabled: true,
      backgroundModeEnabled: getPermission('location-background').granted,
      ...(platform() === 'android' && { gpsAvailable: true, networkAvailable: true, passiveAvailable: true }),
    }
  },
  async hasServicesEnabledAsync() {
    return true
  },
  async enableNetworkProviderAsync() {},

  async getLastKnownPositionAsync(options: { maxAge?: number } = {}) {
    ensureForeground()
    const last = position(30_000)
    return options.maxAge !== undefined && options.maxAge < 30_000 ? null : last
  },
  async getCurrentPositionAsync() {
    ensureForeground()
    return position()
  },
  async watchPositionImplAsync(watchId: number, options: { timeInterval?: number } = {}) {
    ensureForeground()
    const emit = () => LocationEventEmitter.emit('Expo.locationChanged', { watchId, location: position() })
    setTimeout(emit, 0)
    // A phone that is not moving reports once on iOS; Android's fused provider keeps reporting at its interval.
    if (platform() === 'android') {
      watches().set(watchId, setInterval(emit, Math.max(options.timeInterval ?? 5000, 1000)))
    }
    return watchId
  },
  async removeWatchAsync(watchId: number) {
    clearInterval(watches().get(watchId))
    watches().delete(watchId)
  },
  async watchDeviceHeading(headingId: number) {
    setTimeout(() => LocationEventEmitter.emit('Expo.headingChanged', { watchId: headingId, heading: { trueHeading: 12, magHeading: 0, accuracy: 3 } }), 0)
  },

  async geocodeAsync(query: string) {
    const words = query.toLowerCase().split(/[\s,]+/).filter((word) => word.length > 2)
    const match = PLACES.find((place) => {
      const text = [place.name, place.street, place.city, place.region, place.country, place.postalCode].join(' ').toLowerCase()
      return words.length > 0 && words.every((word) => text.includes(word))
    })
    return match === undefined ? [] : [{ latitude: match.latitude, longitude: match.longitude, altitude: match.altitude, accuracy: 50 }]
  },
  async reverseGeocodeAsync(location: { latitude: number; longitude: number }) {
    const nearest = [...PLACES].sort((a, b) => distance(a, location) - distance(b, location))[0]
    return distance(nearest, location) < 50_000 ? [address(nearest)] : []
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
