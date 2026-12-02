import { getPermission, platform, plugin, requestPermission } from 'web-sim/runtime'
import { INITIAL_MOTION, type MotionState, stepsToday } from '../../state.ts'

const motion = () => plugin<MotionState>('motion', INITIAL_MOTION)

/**
 * Steps between two times: today's count from the motion panel, taken evenly since midnight. Earlier days have none.
 */
function stepsBetween(start: number, end: number): number {
  const now = Date.now()
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  const overlap = Math.min(end, now) - Math.max(start, midnight)
  if (overlap <= 0 || now <= midnight) {
    return 0
  }
  return Math.round(stepsToday(motion().get(), now) * Math.min(1, overlap / (now - midnight)))
}

/**
 * The pedometer, counting the motion panel's steps: the count it sets, and the steps a walk adds. A watch hears the
 * steps taken since it began. iOS asks for motion access, Android for activity recognition.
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
          return { steps: stepsBetween(start, end) }
        },
      }
    : {}),
  addListener(_eventName: string, listener: (result: { steps: number }) => void) {
    const start = stepsToday(motion().get(), Date.now())
    const remove = motion().watch((next, previous) => {
      const [steps, last] = [stepsToday(next, Date.now()), stepsToday(previous, Date.now())]
      if (steps > last) {
        listener({ steps: Math.max(0, steps - start) })
      }
    })
    return { remove }
  },
  startObserving() {},
  stopObserving() {},
}

export default ExponentPedometer
