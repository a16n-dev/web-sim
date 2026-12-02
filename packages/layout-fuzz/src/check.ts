/**
 * Compares what the simulator drew and reported with Yoga's layout of the same case.
 *
 * - `box`: a node's border box, from the case's frame, is off by more than a pixel.
 * - `event-stale`: onLayout's last report isn't where the view is now (it never fired, or missed a change).
 * - `event-frame`: the view is where Yoga puts it, and onLayout reported where it is, but measured from a different
 *   parent than React Native's (an element react-native-web adds around it).
 */
import { applyOps, walk, type Case } from './tree.ts'
import { layout, type Frame } from './yoga.ts'

export type Measured = { boxes: Record<number, Frame>; events: Record<number, Frame>; parents: Record<number, Frame> }
export type Category = 'box' | 'event-stale' | 'event-frame'
export type Failure = { category: Category; phase: 'mount' | 'update'; id: number; expected: Frame | null; actual: Frame | null }

const TOLERANCE = 1

const differs = (a: Frame, b: Frame) =>
  Math.abs(a.x - b.x) > TOLERANCE ||
  Math.abs(a.y - b.y) > TOLERANCE ||
  Math.abs(a.width - b.width) > TOLERANCE ||
  Math.abs(a.height - b.height) > TOLERANCE

/** The tree the app is given for the second phase, if the case changes it. */
export function after(c: Case) {
  return c.ops === undefined || c.ops.length === 0 ? undefined : applyOps(c.root, c.ops)
}

function compare(c: Case, phase: Failure['phase'], measured: Measured): Failure[] {
  const expected = layout(c)
  const failures: Failure[] = []
  const parents = new Map<number, number>()
  walk(c.root, (n, parent) => {
    if (parent !== null) parents.set(n.id, parent.id)
  })
  const placed = (id: number | undefined) => {
    if (id === undefined) return true
    const actual = measured.boxes[id]
    return actual !== undefined && !differs(expected.boxes.get(id)!, actual)
  }
  for (const [id, box] of expected.boxes) {
    if (expected.hidden.has(id)) continue
    const actual = measured.boxes[id]
    if (actual === undefined || differs(box, actual)) {
      failures.push({ category: 'box', phase, id, expected: box, actual: actual ?? null })
      continue
    }
    const event = measured.events[id]
    const drawn = measured.parents[id]
    if (event === undefined || differs(event, drawn)) {
      failures.push({ category: 'event-stale', phase, id, expected: drawn, actual: event ?? null })
      continue
    }
    const frame = expected.frames.get(id)!
    // A parent that is off makes its children's frames off too: that is the parent's box failure.
    if (differs(event, frame) && placed(parents.get(id))) failures.push({ category: 'event-frame', phase, id, expected: frame, actual: event })
  }
  return failures
}

export function check(c: Case, result: { a: Measured; b?: Measured }): Failure[] {
  const failures = compare(c, 'mount', result.a)
  const changed = after(c)
  if (changed !== undefined && result.b !== undefined) {
    // A failure that was already there before the change is the mount's, not the change's.
    const before = new Set(failures.map((f) => f.category))
    failures.push(...compare({ ...c, root: changed, ops: undefined }, 'update', result.b).filter((f) => !before.has(f.category)))
  }
  return failures
}
