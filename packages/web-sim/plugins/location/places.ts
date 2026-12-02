/**
 * The panel's preset places, which geocoding also answers from, so an address the app looks up matches the panel.
 * The first two are where the platform simulators put the phone: Apple Park in Xcode's Simulator, Google's
 * headquarters in the Android emulator.
 */
export type Place = {
  id: string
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

export const PLACES: Place[] = [
  { id: 'apple-park', latitude: 37.3349, longitude: -122.009, altitude: 25, name: 'Apple Park', streetNumber: '1', street: 'Apple Park Way', district: null, city: 'Cupertino', subregion: 'Santa Clara County', region: 'CA', postalCode: '95014', country: 'United States', isoCountryCode: 'US', timezone: 'America/Los_Angeles' },
  { id: 'googleplex', latitude: 37.422, longitude: -122.0841, altitude: 5, name: 'Googleplex', streetNumber: '1600', street: 'Amphitheatre Parkway', district: null, city: 'Mountain View', subregion: 'Santa Clara County', region: 'CA', postalCode: '94043', country: 'United States', isoCountryCode: 'US', timezone: 'America/Los_Angeles' },
  { id: 'san-francisco', latitude: 37.7955, longitude: -122.3937, altitude: 4, name: 'Ferry Building', streetNumber: '1', street: 'Ferry Building', district: 'Embarcadero', city: 'San Francisco', subregion: 'San Francisco County', region: 'CA', postalCode: '94111', country: 'United States', isoCountryCode: 'US', timezone: 'America/Los_Angeles' },
  { id: 'new-york', latitude: 40.758, longitude: -73.9855, altitude: 15, name: 'Times Square', streetNumber: '1560', street: 'Broadway', district: 'Midtown', city: 'New York', subregion: 'New York County', region: 'NY', postalCode: '10036', country: 'United States', isoCountryCode: 'US', timezone: 'America/New_York' },
  { id: 'london', latitude: 51.5007, longitude: -0.1246, altitude: 10, name: 'Westminster', streetNumber: null, street: 'Bridge Street', district: 'Westminster', city: 'London', subregion: 'Greater London', region: 'England', postalCode: 'SW1A 0AA', country: 'United Kingdom', isoCountryCode: 'GB', timezone: 'Europe/London' },
  { id: 'paris', latitude: 48.8584, longitude: 2.2945, altitude: 35, name: 'Tour Eiffel', streetNumber: '5', street: 'Avenue Anatole France', district: '7e Arrondissement', city: 'Paris', subregion: 'Paris', region: 'Île-de-France', postalCode: '75007', country: 'France', isoCountryCode: 'FR', timezone: 'Europe/Paris' },
  { id: 'tokyo', latitude: 35.6586, longitude: 139.7454, altitude: 20, name: 'Tokyo Tower', streetNumber: '2-8', street: 'Shibakoen 4-chome', district: 'Minato', city: 'Tokyo', subregion: null, region: 'Tokyo', postalCode: '105-0011', country: 'Japan', isoCountryCode: 'JP', timezone: 'Asia/Tokyo' },
  { id: 'sydney', latitude: -33.8568, longitude: 151.2153, altitude: 5, name: 'Sydney Opera House', streetNumber: '2', street: 'Bennelong Point', district: null, city: 'Sydney', subregion: null, region: 'NSW', postalCode: '2000', country: 'Australia', isoCountryCode: 'AU', timezone: 'Australia/Sydney' },
]

/** Where the platform's simulator puts the phone. */
export function simulatorPlace(platform: 'ios' | 'android'): Place {
  return PLACES[platform === 'ios' ? 0 : 1]
}
