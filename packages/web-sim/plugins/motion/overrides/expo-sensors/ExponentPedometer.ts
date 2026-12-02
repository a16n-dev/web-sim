import { getPermission, platform, requestPermission } from 'web-sim/runtime'

/** Steps in a typical day, taken between 7am and 11pm. */
const STEPS_PER_DAY = 7200
const HOUR = 3_600_000

/** A repeatable 0..1 for an hour, so asking twice for the same time gives the same steps. */
function hourly(hourStart: number): number {
  let seed = Math.floor(hourStart / HOUR) * 2654435761
  seed = (seed ^ (seed >>> 13)) * 1274126177
  return ((seed ^ (seed >>> 16)) >>> 0) / 4294967295
}

/** Steps walked in one hour starting at `hourStart`, in local time: none at night, more around commutes. */
function stepsInHour(hourStart: number): number {
  const hour = new Date(hourStart).getHours()
  if (hour < 7 || hour >= 23) {
    return 0
  }
  const busy = hour === 8 || hour === 12 || hour === 17 || hour === 18 ? 2.2 : 1
  return Math.round((STEPS_PER_DAY / 16) * busy * (0.3 + hourly(hourStart) * 1.1) * 0.75)
}

function stepsBetween(start: number, end: number): number {
  let steps = 0
  for (let hourStart = Math.floor(start / HOUR) * HOUR; hourStart < end; hourStart += HOUR) {
    const overlap = Math.min(end, hourStart + HOUR) - Math.max(start, hourStart)
    steps += stepsInHour(hourStart) * (overlap / HOUR)
  }
  return Math.round(steps)
}

/**
 * The pedometer: a history of a day's ordinary walking. A watch hears nothing new while the simulated phone sits
 * still. iOS asks for motion access, Android for activity recognition.
 */
const ExponentPedometer = {
  async isAvailableAsync() {
    return true
  },
  async getPermissionsAsync() {
    return getPermission('motion')
  },
  async requestPermissionsAsync() {
    return requestPermission('motion')
  },
  ...(platform() === 'ios'
    ? {
        async getStepCountAsync(start: number, end: number) {
          return { steps: stepsBetween(start, Math.min(end, Date.now())) }
        },
      }
    : {}),
  addListener(_eventName: string, _listener: (result: { steps: number }) => void) {
    return { remove() {} }
  },
  startObserving() {},
  stopObserving() {},
}

export default ExponentPedometer
