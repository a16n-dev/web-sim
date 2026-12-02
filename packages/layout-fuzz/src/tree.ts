/**
 * The fuzzer's view trees: what a case is, a seeded generator of random ones, and the changes a case makes to its
 * tree after the first layout (for onLayout). A case is plain JSON, so it is saved as a regression test as it is and
 * sent to the app's frame as it is.
 */

export type Value = number | string
export type Style = Record<string, Value>

export type Node = {
  id: number
  kind: 'view' | 'scroll' | 'flatlist'
  /** Passed as the `style` prop. */
  style: Style
  /** Written onto the element's inline style after render, as Reanimated's animated styles are on the web. */
  inline?: Style
  /** `StyleSheet.create` (atomic classes) rather than a style object. */
  sheet?: boolean
  horizontal?: boolean
  paging?: boolean
  contentStyle?: Style
  children: Node[]
}

/** A change made to the tree after it has been laid out once. */
export type Op =
  | { op: 'style'; id: number; key: string; value: Value | null; inline?: boolean }
  | { op: 'remove'; id: number }
  | { op: 'insert'; parent: number; index: number; node: Node }

export type Case = {
  /** The frame the tree is laid out in: the root view's parent, a column this size. */
  width: number
  height: number
  root: Node
  ops?: Op[]
}

/** mulberry32: small, fast and seedable. */
export function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    chance: (p: number) => next() < p,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
  }
}

export type Rng = ReturnType<typeof rng>

const LENGTHS = [0, 8, 10, 20, 24, 40, 50, 64, 80, 100, 120, 150, 200, 300] as const
const PERCENTS = ['10%', '25%', '33%', '50%', '75%', '100%'] as const
const SMALL = [0, 4, 8, 10, 12, 16, 20] as const

function length(r: Rng): Value {
  return r.chance(0.7) ? r.pick(LENGTHS) : r.pick(PERCENTS)
}

function small(r: Rng): Value {
  return r.chance(0.85) ? r.pick(SMALL) : r.pick(['5%', '10%'])
}

function containerStyle(r: Rng, style: Style) {
  if (r.chance(0.45)) style.flexDirection = r.pick(['row', 'row', 'column', 'row-reverse', 'column-reverse'])
  if (r.chance(0.35)) style.justifyContent = r.pick(['flex-start', 'center', 'flex-end', 'space-between', 'space-around', 'space-evenly'])
  if (r.chance(0.35)) style.alignItems = r.pick(['flex-start', 'center', 'flex-end', 'stretch'])
  if (r.chance(0.12)) style.flexWrap = r.pick(['wrap', 'wrap-reverse'])
  if (style.flexWrap !== undefined && r.chance(0.5)) style.alignContent = r.pick(['flex-start', 'center', 'flex-end', 'stretch', 'space-between', 'space-around'])
  if (r.chance(0.15)) style[r.pick(['gap', 'rowGap', 'columnGap'])] = r.pick(SMALL)
  if (r.chance(0.25)) style[r.pick(['padding', 'paddingHorizontal', 'paddingVertical', 'paddingTop', 'paddingLeft', 'paddingBottom', 'paddingRight'])] = small(r)
}

function itemStyle(r: Rng, style: Style, leaf: boolean) {
  const sized = leaf ? 0.8 : 0.3
  if (r.chance(sized)) style.width = length(r)
  if (r.chance(sized)) style.height = length(r)
  if (r.chance(0.1)) style[r.pick(['minWidth', 'maxWidth', 'minHeight', 'maxHeight'])] = length(r)
  if (r.chance(0.3)) {
    const flex = r.pick(['flex', 'flexGrow', 'flexGrow', 'flexShrink', 'flexBasis'])
    style[flex] = flex === 'flexBasis' ? length(r) : r.pick([0, 1, 1, 1, 2])
  }
  if (r.chance(0.15)) style.alignSelf = r.pick(['flex-start', 'center', 'flex-end', 'stretch', 'auto'])
  if (r.chance(0.2)) style[r.pick(['margin', 'marginHorizontal', 'marginVertical', 'marginTop', 'marginLeft', 'marginRight', 'marginBottom'])] = r.chance(0.1) ? 'auto' : small(r)
  if (r.chance(0.08)) style.aspectRatio = r.pick([1, 1.5, 0.5, 16 / 9])
  if (r.chance(0.06)) style.borderWidth = r.pick([1, 2, 4])
  if (r.chance(0.08)) style.overflow = 'hidden'
  if (r.chance(0.04)) style.display = 'none'
  if (r.chance(0.06)) style[r.pick(['top', 'left', 'right', 'bottom'])] = r.pick(SMALL)
}

function absoluteStyle(r: Rng): Style {
  const style: Style = { position: 'absolute' }
  const insets = r.pick([
    ['top', 'left', 'right', 'bottom'],
    ['left', 'right'],
    ['top', 'bottom'],
    ['top', 'left'],
    ['bottom', 'right'],
    [],
  ])
  for (const inset of insets) style[inset] = r.chance(0.8) ? r.pick([0, 0, 0, 10, 20]) : r.pick(['10%', '50%'])
  if (r.chance(0.4)) style.width = length(r)
  if (r.chance(0.4)) style.height = length(r)
  return style
}

/** A random tree of at most about `budget` nodes. */
export function generate(r: Rng, maxNodes = 14): Case {
  let nextId = 1
  let left = r.int(2, maxNodes)

  function node(depth: number, inList: boolean): Node {
    left--
    const id = nextId++
    const roll = r.next()
    const canScroll = !inList && depth > 0 && depth < 3
    const kind: Node['kind'] = canScroll && roll < 0.12 ? 'scroll' : canScroll && roll < 0.2 ? 'flatlist' : 'view'
    const n: Node = { id, kind, style: {}, children: [] }
    if (r.chance(0.5)) n.sheet = true
    const childCount = left <= 0 || depth >= 4 ? 0 : kind === 'view' ? r.pick([0, 0, 1, 2, 2, 3, 4]) : r.int(1, 4)
    const leaf = childCount === 0
    if (kind === 'view' && depth > 0 && r.chance(0.12)) {
      Object.assign(n.style, absoluteStyle(r))
      // Reanimated: an animated style's position, insets and size are written onto the element.
      if (r.chance(0.5)) {
        n.inline = {}
        for (const key of Object.keys(n.style)) {
          if (key !== 'position' || r.chance(0.8)) {
            n.inline[key] = n.style[key]
            delete n.style[key]
          }
        }
      }
    } else if (depth > 0) {
      itemStyle(r, n.style, leaf)
    }
    if (kind === 'view' && !leaf) containerStyle(r, n.style)
    if (kind !== 'view') {
      if (r.chance(0.5)) n.horizontal = true
      if (r.chance(0.4)) n.paging = true
      if (r.chance(0.3)) {
        n.contentStyle = {}
        if (r.chance(0.5)) n.contentStyle.flexGrow = 1
        if (r.chance(0.5)) n.contentStyle.padding = r.pick(SMALL)
        if (r.chance(0.3)) n.contentStyle.alignItems = r.pick(['center', 'flex-start', 'stretch'])
      }
    }
    for (let i = 0; i < childCount && left > 0; i++) n.children.push(node(depth + 1, kind === 'flatlist'))
    return n
  }

  const root = node(0, false)
  if (r.chance(0.6)) root.style.flex = 1
  const [width, height] = r.pick([
    [402, 874],
    [402, 874],
    [375, 667],
    [300, 400],
  ])
  return { width, height, root }
}

export function walk(node: Node, visit: (node: Node, parent: Node | null) => void, parent: Node | null = null) {
  visit(node, parent)
  for (const child of node.children) walk(child, visit, node)
}

export function ids(root: Node): number[] {
  const all: number[] = []
  walk(root, (n) => all.push(n.id))
  return all
}

/** Random changes to a laid out tree: a size, a margin or an inset, a node added or removed. */
export function mutations(r: Rng, root: Node): Op[] {
  const nodes: Node[] = []
  walk(root, (n) => nodes.push(n))
  const ops: Op[] = []
  let nextId = Math.max(...nodes.map((n) => n.id)) + 1
  const count = r.int(1, 3)
  for (let i = 0; i < count; i++) {
    const target = r.pick(nodes)
    const roll = r.next()
    if (roll < 0.55 && target.id !== root.id) {
      const inline = target.inline !== undefined && r.chance(0.6)
      const key = inline
        ? r.pick(Object.keys(target.inline!).filter((k) => k !== 'position').concat(['left', 'top', 'width']))
        : r.pick(['width', 'height', 'marginTop', 'marginLeft', 'padding', 'flexGrow', 'top', 'left'])
      const value = key === 'flexGrow' ? r.pick([0, 1, 2]) : r.chance(0.15) ? null : r.pick([0, 10, 30, 60, 100, 150])
      ops.push({ op: 'style', id: target.id, key, value, inline })
    } else if (roll < 0.8 && target.kind === 'view') {
      const node: Node = { id: nextId++, kind: 'view', style: { width: r.pick(LENGTHS), height: r.pick(LENGTHS) }, children: [] }
      if (r.chance(0.5)) node.sheet = true
      ops.push({ op: 'insert', parent: target.id, index: r.int(0, target.children.length), node })
    } else if (target.id !== root.id) {
      ops.push({ op: 'remove', id: target.id })
    }
  }
  return ops
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** The tree after its changes. Changes to nodes that are no longer in it are skipped. */
export function applyOps(root: Node, ops: Op[]): Node {
  const out = clone(root)
  for (const op of ops) {
    if (op.op === 'style') {
      walk(out, (n) => {
        if (n.id !== op.id) return
        const target = op.inline ? (n.inline ??= {}) : n.style
        if (op.value === null) delete target[op.key]
        else target[op.key] = op.value
      })
    } else if (op.op === 'remove') {
      walk(out, (n) => {
        n.children = n.children.filter((c) => c.id !== op.id)
      })
    } else {
      walk(out, (n) => {
        if (n.id === op.parent) n.children.splice(Math.min(op.index, n.children.length), 0, clone(op.node))
      })
    }
  }
  return out
}
