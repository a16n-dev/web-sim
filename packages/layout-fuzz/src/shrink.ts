/**
 * Shrinks a failing case to a minimal one that still fails the same way (same category, same phase): drops changes,
 * nodes, flags and style properties one at a time, keeping each removal that still fails, until none can go.
 */
import type { Failure } from './check.ts'
import { walk, type Case, type Node } from './tree.ts'

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function withoutNode(c: Case, id: number): Case {
  const out = clone(c)
  walk(out.root, (n) => {
    n.children = n.children.filter((child) => child.id !== id)
  })
  const gone = new Set<number>()
  const all = new Set<number>()
  walk(out.root, (n) => all.add(n.id))
  walk(c.root, (n) => {
    if (!all.has(n.id)) gone.add(n.id)
  })
  out.ops = out.ops?.filter((op) => !gone.has(op.op === 'insert' ? op.parent : op.id))
  return out
}

/** Every case one step smaller than `c`. */
function* candidates(c: Case): Generator<Case> {
  for (let i = 0; i < (c.ops?.length ?? 0); i++) {
    const out = clone(c)
    out.ops!.splice(i, 1)
    if (out.ops!.length === 0) delete out.ops
    yield out
  }
  const nodes: Node[] = []
  walk(c.root, (n) => nodes.push(n))
  for (const node of nodes.slice(1).reverse()) yield withoutNode(c, node.id)
  // A node replaced by its only child.
  for (const node of nodes) {
    if (node.children.length !== 1 || node === c.root) continue
    const out = clone(c)
    walk(out.root, (n) => {
      n.children = n.children.map((child) => (child.id === node.id ? child.children[0] : child))
    })
    yield out
  }
  for (const node of nodes) {
    const edit = (change: (n: Node) => void) => {
      const out = clone(c)
      walk(out.root, (n) => {
        if (n.id === node.id) change(n)
      })
      return out
    }
    if (node.kind !== 'view') yield edit((n) => (n.kind = n.kind === 'flatlist' ? 'scroll' : 'view'))
    for (const flag of ['sheet', 'paging', 'horizontal', 'contentStyle'] as const) {
      if (node[flag] !== undefined) yield edit((n) => delete n[flag])
    }
    for (const key of Object.keys(node.style)) yield edit((n) => delete n.style[key])
    for (const key of Object.keys(node.inline ?? {})) {
      yield edit((n) => {
        delete n.inline![key]
        if (Object.keys(n.inline!).length === 0) delete n.inline
      })
    }
    for (const key of Object.keys(node.contentStyle ?? {})) yield edit((n) => delete n.contentStyle![key])
    for (const [key, value] of Object.entries(node.style)) {
      if (typeof value === 'number' && value !== 0 && value !== 1 && key !== 'aspectRatio') yield edit((n) => (n.style[key] = 100))
      if (typeof value === 'string' && value.endsWith('%') && value !== '100%') yield edit((n) => (n.style[key] = '100%'))
    }
  }
  if (c.width !== 402 || c.height !== 874) yield { ...clone(c), width: 402, height: 874 }
}

export async function shrink(
  c: Case,
  failure: Pick<Failure, 'category' | 'phase'>,
  fails: (c: Case) => Promise<Failure[]>,
  budget = 250,
): Promise<{ case: Case; failures: Failure[] }> {
  const same = (failures: Failure[]) => failures.filter((f) => f.category === failure.category && f.phase === failure.phase)
  let current = c
  let currentFailures = same(await fails(c))
  let tries = 0
  let progress = true
  while (progress && tries < budget) {
    progress = false
    for (const candidate of candidates(current)) {
      if (++tries > budget) break
      const found = same(await fails(candidate))
      if (found.length > 0) {
        current = candidate
        currentFailures = found
        progress = true
        break
      }
    }
  }
  return { case: current, failures: currentFailures }
}
