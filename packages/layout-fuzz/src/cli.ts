/**
 * pnpm fuzz:layout [--runs 300] [--seed n] [--cases-only] [--save] [--pages 4] [--max-findings 30] [--port 5390]
 *                  [--device iphone-17-pro] [--headed]
 *
 * Checks the saved cases in cases/ first: a `fixed` case that fails again is a regression, and fails the run. An
 * `open` case is a known bug, reported and not failed on (it says when it starts passing). Then lays out `--runs`
 * random trees from `--seed` on `--pages` pages side by side, shrinks each kind of failure a case has (its category
 * and phase) to a minimal case, and prints the distinct ones, up to `--max-findings` (later failures are counted). `--save` writes
 * new ones to cases/ as `open`. Every finding is also written to .out/findings.json.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { after, check, type Failure } from './check.ts'
import { startSim, type Run } from './sim.ts'
import { shrink } from './shrink.ts'
import { family } from './families.ts'
import { generate, mutations, rng, walk, type Case } from './tree.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CASES = path.join(ROOT, 'cases')

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '300' },
    seed: { type: 'string' },
    port: { type: 'string', default: '5390' },
    device: { type: 'string', default: 'iphone-17-pro' },
    'cases-only': { type: 'boolean', default: false },
    save: { type: 'boolean', default: false },
    headed: { type: 'boolean', default: false },
    pages: { type: 'string', default: '4' },
    'max-findings': { type: 'string', default: '30' },
  },
})

type Saved = { name: string; status: 'fixed' | 'open'; note: string; case: Case }

const CATEGORY_ORDER: Failure['category'][] = ['box', 'event-stale', 'event-frame']

/** What a minimal case is made of: its failure, node kinds, flags and style properties. Two findings alike are one bug. */
function signature(c: Case, failure: Pick<Failure, 'category' | 'phase'>): string {
  const parts = new Set<string>()
  walk(c.root, (n) => {
    if (n.kind !== 'view') parts.add(n.kind)
    if (n.horizontal) parts.add('horizontal')
    if (n.paging) parts.add('paging')
    for (const key of Object.keys(n.style)) parts.add(key)
    for (const key of Object.keys(n.inline ?? {})) parts.add(`inline:${key}`)
    for (const key of Object.keys(n.contentStyle ?? {})) parts.add(`content:${key}`)
  })
  for (const op of c.ops ?? []) parts.add(op.op === 'style' ? `op:${op.inline ? 'inline:' : ''}${op.key}` : `op:${op.op}`)
  return `${failure.category}/${failure.phase} ${[...parts].sort().join(',')}`
}

const round = (frame: { x: number; y: number; width: number; height: number } | null) =>
  frame === null ? 'none' : `${+frame.x.toFixed(1)},${+frame.y.toFixed(1)} ${+frame.width.toFixed(1)}×${+frame.height.toFixed(1)}`

function describe(failures: Failure[]) {
  return failures
    .slice(0, 4)
    .map((f) => `    ${f.category} (${f.phase}) node ${f.id}: Yoga ${round(f.expected)}, simulator ${round(f.actual)}`)
    .join('\n')
}

function loadCases(): Saved[] {
  mkdirSync(CASES, { recursive: true })
  return readdirSync(CASES)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(path.join(CASES, file), 'utf8')) as Saved)
}

const sim = await startSim({ port: Number(values.port), device: values.device!, headed: values.headed, pages: Number(values.pages) })
const failsOn = (run: Run) => async (c: Case) => check(c, await run(c, after(c)))
const fails = failsOn(sim.runners[0])
let regressions = 0

try {
  const saved = loadCases()
  if (saved.length > 0) console.log(`Saved cases (${saved.length}):`)
  const known = new Set<string>()
  for (const entry of saved) {
    const failures = await fails(entry.case)
    if (entry.status === 'fixed') {
      if (failures.length > 0) {
        regressions++
        console.log(`  ✗ ${entry.name}: fails again\n${describe(failures)}`)
      } else console.log(`  ✓ ${entry.name}`)
    } else {
      for (const f of failures) known.add(signature(entry.case, f))
      console.log(failures.length > 0 ? `  · ${entry.name}: open` : `  ! ${entry.name}: open, but passes now: mark it fixed`)
    }
  }

  if (!values['cases-only']) {
    const runs = Number(values.runs)
    const seed = values.seed !== undefined ? Number(values.seed) : Math.floor(Math.random() * 1e9)
    console.log(`\nFuzzing ${runs} cases from seed ${seed}`)
    const findings = new Map<string, { seed: number; family: string | null; case: Case; failures: Failure[] }>()
    const maxFindings = Number(values['max-findings'])
    let failing = 0
    let next = 0
    const worker = async (run: Run) => {
      const fails = failsOn(run)
      while (next < runs) {
        const i = next++
        const r = rng(seed + i)
        const c = generate(r)
        if (r.chance(0.5)) c.ops = mutations(r, c.root)
        const failures = await fails(c)
        if (failures.length === 0) continue
        failing++
        // Each kind of failure in the case, rarest first: a box that is off usually makes its onLayout off too.
        const kinds = new Map<string, Failure>()
        for (const f of failures) kinds.set(`${f.category}/${f.phase}`, f)
        const ordered = [...kinds.values()].sort((a, b) => CATEGORY_ORDER.indexOf(b.category) - CATEGORY_ORDER.indexOf(a.category))
        for (const kind of ordered) {
          if (findings.size >= maxFindings) break
          const small = await shrink(c, kind, fails)
          if (small.failures.length === 0) continue
          const key = signature(small.case, kind)
          if (known.has(key) || findings.has(key)) continue
          const kin = family(small.case, small.failures[0])?.id ?? null
          findings.set(key, { seed: seed + i, family: kin, ...small })
          console.log(`\n  #${findings.size} seed ${seed + i} [${kin ?? 'new'}]: ${key}\n${describe(small.failures)}\n    ${JSON.stringify(small.case)}`)
        }
      }
    }
    await Promise.all(sim.runners.map(worker))
    console.log(`\n${failing} of ${runs} cases failed; ${findings.size} distinct minimal failures.`)
    const byFamily = new Map<string, number>()
    for (const f of findings.values()) byFamily.set(f.family ?? 'new', (byFamily.get(f.family ?? 'new') ?? 0) + 1)
    console.log([...byFamily].map(([name, count]) => `  ${name}: ${count}`).join('\n'))
    if (byFamily.has('new')) console.log('Findings marked [new] fit no known difference (src/families.ts): look at those first.')
    mkdirSync(path.join(ROOT, '.out'), { recursive: true })
    writeFileSync(path.join(ROOT, '.out/findings.json'), JSON.stringify([...findings].map(([key, f]) => ({ key, ...f })), null, 2))
    if (values.save) {
      let n = readdirSync(CASES).length
      for (const [key, f] of findings) {
        const name = `found-${String(++n).padStart(3, '0')}`
        const entry: Saved = { name, status: 'open', note: key, case: f.case }
        writeFileSync(path.join(CASES, `${name}.json`), `${JSON.stringify(entry, null, 2)}\n`)
      }
    }
  }
} finally {
  await sim.close()
}

if (regressions > 0) {
  console.log(`\n${regressions} saved case(s) regressed.`)
  process.exit(1)
}
