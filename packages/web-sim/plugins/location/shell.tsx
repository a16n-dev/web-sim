import { MapPinIcon } from '@phosphor-icons/react'
import { Button, defineShellPlugin, Field, NumberField, type PluginContext, Progress, Row, Select, Toggle } from 'web-sim/shell'
import { along, type Coordinates, distance, offset, pathLength } from './geo.ts'
import { PLACES, simulatorPlace } from './places.ts'
import { currentPosition, defaultAccuracy, INITIAL_LOCATION, type LocationState, type Position } from './state.ts'

/** How often a route moves the phone on: once a second, as a GPS fix. */
const TICK_MS = 1000

/** Route presets, as metres east and north of where the phone is, and the speed they go at. */
const PRESETS = {
  walk: { name: 'Walk', speed: 1.4, legs: [[0, 0], [0, 150], [120, 150], [120, 320], [260, 320]] },
  city: { name: 'City drive', speed: 12, legs: [[0, 0], [0, 500], [600, 500], [600, 1100], [1400, 1100], [1400, 600], [2000, 600]] },
  freeway: { name: 'Freeway', speed: 30, legs: [[0, 0], [2000, 3000], [3000, 7000], [5500, 11000], [9000, 14000], [13000, 15500]] },
} as const

type PresetName = keyof typeof PRESETS

type RouteArgs = { points?: Coordinates[]; speed?: number; loop?: boolean; name?: string; preset?: PresetName }
type GoToArgs = Coordinates & { speed?: number }

type Context = PluginContext<LocationState>

function platform(context: Context) {
  return context.sim().device.platform
}

function startRoute(context: Context, points: Coordinates[], speed: number, loop: boolean, name: string) {
  if (points.length < 2 || !(speed > 0)) {
    throw new Error('A route needs two or more points and a speed above 0 m/s')
  }
  const here = currentPosition(context.state(), platform(context))
  const start = along(points, 0)
  context.set({
    route: { name, points, speed, loop, travelled: 0, length: pathLength(points), paused: false },
    position: { ...here, latitude: start.latitude, longitude: start.longitude, heading: start.heading, speed },
  })
}

/** Moves the phone along its route by one tick. At the end it loops, or stops there. */
function step(context: Context, seconds: number) {
  const { route } = context.state()
  if (route === null || route.paused) {
    return
  }
  const here = currentPosition(context.state(), platform(context))
  let travelled = route.travelled + route.speed * seconds
  if (travelled >= route.length && !route.loop) {
    const end = along(route.points, route.length)
    context.set({ route: null, position: { ...here, latitude: end.latitude, longitude: end.longitude, heading: end.heading, speed: 0 } })
    return
  }
  travelled = route.length > 0 ? travelled % route.length : 0
  const point = along(route.points, travelled)
  context.set({
    route: { ...route, travelled },
    position: { ...here, latitude: point.latitude, longitude: point.longitude, heading: point.heading, speed: route.speed },
  })
}

const km = (metres: number) => (metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`)

function nearestPlace(position: Coordinates) {
  return PLACES.map((place) => ({ place, metres: distance(place, position) })).sort((a, b) => a.metres - b.metres)[0]
}

export default defineShellPlugin<LocationState>({
  id: 'location',
  title: 'Location',
  icon: MapPinIcon,
  initialState: INITIAL_LOCATION,
  actions: {
    /** Moves to a point: at once, or at `speed` m/s in a straight line. */
    goTo: (context, args) => {
      const { latitude, longitude, speed } = args as GoToArgs
      const here = currentPosition(context.state(), platform(context))
      if (speed !== undefined && speed > 0) {
        startRoute(context, [here, { latitude, longitude }], speed, false, 'Go to')
      } else {
        context.set({ route: null, position: { ...here, latitude, longitude, speed: 0 } })
      }
      return context.state()
    },
    /** Travels `points` at `speed` m/s, looping if `loop`; or a preset (`walk`, `city`, `freeway`) from here. */
    route: (context, args) => {
      const { points, speed, loop = false, name, preset } = (args ?? {}) as RouteArgs
      if (preset !== undefined) {
        const chosen = PRESETS[preset]
        if (chosen === undefined) {
          throw new Error(`No route preset '${preset}'. Presets: ${Object.keys(PRESETS).join(', ')}`)
        }
        const here = currentPosition(context.state(), platform(context))
        startRoute(context, chosen.legs.map(([east, north]) => offset(here, east, north)), speed ?? chosen.speed, loop, chosen.name)
      } else {
        startRoute(context, points ?? [], speed ?? 1.4, loop, name ?? 'Route')
      }
      return context.state()
    },
    pause: (context) => {
      const { route } = context.state()
      if (route !== null) {
        context.set({ route: { ...route, paused: true }, position: { ...currentPosition(context.state(), platform(context)), speed: 0 } })
      }
      return context.state()
    },
    resume: (context) => {
      const { route } = context.state()
      if (route !== null) {
        context.set({ route: { ...route, paused: false }, position: { ...currentPosition(context.state(), platform(context)), speed: route.speed } })
      }
      return context.state()
    },
    /** Ends the route where the phone is. */
    stop: (context) => {
      if (context.state().route !== null) {
        context.set({ route: null, position: { ...currentPosition(context.state(), platform(context)), speed: 0 } })
      }
      return context.state()
    },
  },
  setup: (context) => {
    const timer = setInterval(() => step(context, TICK_MS / 1000), TICK_MS)
    return () => clearInterval(timer)
  },
  Panel: ({ state, set, run, sim }) => {
    const os = sim.device.platform
    const position = currentPosition(state, os)
    const edit = (patch: Partial<Position>) => set({ position: { ...position, ...patch } })
    const near = nearestPlace(position)
    const preset = state.position === null ? simulatorPlace(os).id : (PLACES.find((place) => distance(place, position) < 1)?.id ?? 'custom')
    const { route } = state
    return (
      <>
        <Toggle label="Location services" checked={state.servicesEnabled} onChange={(servicesEnabled) => set({ servicesEnabled })} />
        <Field label="Place" value={`${near.place.name} · ${km(near.metres)}`}>
          <Select
            label="Place"
            value={preset}
            options={[
              ...(preset === 'custom' ? [{ value: 'custom', label: 'Custom' }] : []),
              ...PLACES.map((place) => ({ value: place.id, label: `${place.name}, ${place.city}` })),
            ]}
            onChange={(id) => {
              const place = PLACES.find((candidate) => candidate.id === id)
              if (place !== undefined) {
                set({
                  route: null,
                  position: { latitude: place.latitude, longitude: place.longitude, altitude: place.altitude, accuracy: defaultAccuracy(os), heading: 0, speed: 0 },
                })
              }
            }}
          />
        </Field>
        <Row>
          <NumberField label="Lat" value={position.latitude} digits={5} onChange={(latitude) => edit({ latitude: Math.max(-90, Math.min(90, latitude)) })} />
          <NumberField label="Lng" value={position.longitude} digits={5} onChange={(longitude) => edit({ longitude: Math.abs(longitude) <= 180 ? longitude : ((((longitude + 180) % 360) + 360) % 360) - 180 })} />
          <NumberField label="Accuracy" unit="m" value={position.accuracy} onChange={(accuracy) => edit({ accuracy: Math.max(0, accuracy) })} />
          <NumberField label="Altitude" unit="m" value={position.altitude} digits={0} onChange={(altitude) => edit({ altitude })} />
          <NumberField label="Heading" unit="°" value={position.heading} digits={0} onChange={(heading) => edit({ heading: heading >= 0 && heading < 360 ? heading : ((heading % 360) + 360) % 360 })} />
          <NumberField label="Speed" unit="m/s" value={position.speed} digits={1} onChange={(speed) => edit({ speed: Math.max(0, speed) })} />
        </Row>
        <Field label="Route" value={route === null ? 'None' : `${route.name} · ${km(route.travelled)} of ${km(route.length)}`}>
          {route !== null && <Progress label="Route progress" value={route.length > 0 ? route.travelled / route.length : 0} />}
          <Row>
            {(Object.keys(PRESETS) as PresetName[]).map((name) => (
              <Button key={name} title={`${PRESETS[name].name} from here`} pressed={route?.name === PRESETS[name].name} onClick={() => run('route', { preset: name })}>
                {PRESETS[name].name}
              </Button>
            ))}
          </Row>
          {route !== null && (
            <Row>
              <Button title={route.paused ? 'Resume the route' : 'Pause the route'} onClick={() => run(route.paused ? 'resume' : 'pause')}>
                {route.paused ? 'Resume' : 'Pause'}
              </Button>
              <Button title="Stop the route here" onClick={() => run('stop')}>
                Stop
              </Button>
              <Button title="Loop the route" pressed={route.loop} onClick={() => set({ route: { ...route, loop: !route.loop } })}>
                Loop
              </Button>
            </Row>
          )}
        </Field>
      </>
    )
  },
})
