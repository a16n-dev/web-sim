/** Distances and bearings on the Earth, for routes, watches' distance filters and reverse geocoding. */
export type Coordinates = { latitude: number; longitude: number }

const RAD = Math.PI / 180
const EARTH_RADIUS = 6_371_000

/** Metres between two points, along the surface. */
export function distance(a: Coordinates, b: Coordinates): number {
  const dLat = (b.latitude - a.latitude) * RAD
  const dLon = (b.longitude - a.longitude) * RAD
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * RAD) * Math.cos(b.latitude * RAD) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS * Math.asin(Math.sqrt(h))
}

/** The compass bearing from `a` to `b`, in degrees from true north. */
export function bearing(a: Coordinates, b: Coordinates): number {
  const [lat1, lat2, dLon] = [a.latitude * RAD, b.latitude * RAD, (b.longitude - a.longitude) * RAD]
  const y = Math.sin(dLon) * Math.cos(lat2)
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
  return (Math.atan2(y, x) / RAD + 360) % 360
}

/** The point `east` and `north` metres from `origin`. */
export function offset(origin: Coordinates, east: number, north: number): Coordinates {
  return {
    latitude: origin.latitude + north / EARTH_RADIUS / RAD,
    longitude: origin.longitude + east / (EARTH_RADIUS * Math.cos(origin.latitude * RAD)) / RAD,
  }
}

export function pathLength(points: Coordinates[]): number {
  let total = 0
  for (let i = 1; i < points.length; i += 1) {
    total += distance(points[i - 1], points[i])
  }
  return total
}

/** The point `travelled` metres along a path, and the bearing of the leg it is on. */
export function along(points: Coordinates[], travelled: number): Coordinates & { heading: number } {
  let left = travelled
  for (let i = 1; i < points.length; i += 1) {
    const [from, to] = [points[i - 1], points[i]]
    const leg = distance(from, to)
    if (left <= leg || i === points.length - 1) {
      const t = leg === 0 ? 1 : Math.min(1, left / leg)
      return {
        latitude: from.latitude + (to.latitude - from.latitude) * t,
        longitude: from.longitude + (to.longitude - from.longitude) * t,
        heading: bearing(from, to),
      }
    }
    left -= leg
  }
  return { ...points[0], heading: 0 }
}
