import {
  AddressBookIcon,
  AppWindowIcon,
  ArrowDownIcon,
  BatteryHighIcon,
  BellIcon,
  BrowserIcon,
  CalendarBlankIcon,
  CameraIcon,
  ChartBarIcon,
  CheckIcon,
  ClipboardIcon,
  ClockIcon,
  CodeIcon,
  CoffeeIcon,
  CommandIcon,
  CompassIcon,
  CookieIcon,
  CopyIcon,
  DatabaseIcon,
  DeviceMobileIcon,
  DotOutlineIcon,
  FingerprintIcon,
  GlobeIcon,
  ImagesIcon,
  KeyboardIcon,
  MapPinIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  ScrollIcon,
  ShieldCheckIcon,
  SunIcon,
  TerminalIcon,
  TranslateIcon,
  TrashIcon,
  VibrateIcon,
  XIcon,
  type Icon,
} from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { type Actor, ACTORS, type Level, LEVELS, levelAtLeast, type SimEvent } from '../../node/events/shared.ts'
import { type LogFeed, logFeed } from './logFeed.ts'

const ROW_HEIGHT = 24
const OVERSCAN = 12

/** One line in the drawer: an event, or every event of a span folded into the line of its first. */
type Row = { key: string; first: SimEvent; last: SimEvent; events: SimEvent[]; level: Level }

type Filters = { text: string; level: Level; run: 'this' | 'all'; actor: Actor | 'any'; sources: string[] }

const source = (kind: string) => kind.split('.')[0]

/** An icon for each source that web-sim logs, so a row's kind takes 16px, not a column of text. Plugins' own sources get a dot. */
const SOURCE_ICONS: Record<string, Icon> = {
  analytics: ChartBarIcon,
  app: CodeIcon,
  battery: BatteryHighIcon,
  biometrics: FingerprintIcon,
  brightness: SunIcon,
  calendar: CalendarBlankIcon,
  camera: CameraIcon,
  cli: CommandIcon,
  clipboard: ClipboardIcon,
  clock: ClockIcon,
  console: TerminalIcon,
  contacts: AddressBookIcon,
  cookies: CookieIcon,
  haptics: VibrateIcon,
  'home-indicator': MinusIcon,
  'keep-awake': CoffeeIcon,
  keyboard: KeyboardIcon,
  locale: TranslateIcon,
  location: MapPinIcon,
  motion: CompassIcon,
  network: GlobeIcon,
  notifications: BellIcon,
  permissions: ShieldCheckIcon,
  photos: ImagesIcon,
  sim: DeviceMobileIcon,
  storage: DatabaseIcon,
  ui: AppWindowIcon,
  webview: BrowserIcon,
}

const TOOLTIP_SUMMARY = 200

/**
 * The toolbar's button for the log, with a badge counting the errors in this tab's current run since the drawer was
 * last open.
 */
export function LogButton({ tab, open, onToggle }: { tab: string; open: boolean; onToggle: () => void }) {
  const feed = logFeed()
  useSyncExternalStore(feed.subscribe, feed.getVersion)
  const [seen, setSeen] = useState(0)
  const lastId = feed.events.at(-1)?.id ?? 0
  useEffect(() => {
    if (open) {
      setSeen(lastId)
    }
  }, [open, lastId])
  const run = feed.currentRun(tab)
  const errors = open ? 0 : feed.events.filter((event) => event.level === 'error' && event.run === run && event.id > seen).length
  const label = open ? 'Hide log' : errors > 0 ? `Show log (${errors} new error${errors === 1 ? '' : 's'})` : 'Show log'
  return (
    <button type="button" className="ws-icon-button ws-log-button" onClick={onToggle} data-tooltip={label} aria-label={label} aria-pressed={open}>
      <ScrollIcon size={16} />
      {errors > 0 && <span className="ws-log-badge">{errors > 99 ? '99+' : errors}</span>}
    </button>
  )
}

/**
 * The log column left of the stage: the dev server's event log, filtered, newest at the bottom, a request's or a
 * dialog's events folded into one line, and the selected line's events in full under it.
 */
export function LogDrawer({ tab, width, onResize, onClose }: { tab: string; width: number; onResize: (width: number) => void; onClose: () => void }) {
  const feed = logFeed()
  const version = useSyncExternalStore(feed.subscribe, feed.getVersion)
  const [filters, setFilters] = useState<Filters>({ text: '', level: 'info', run: 'this', actor: 'any', sources: [] })
  const [paused, setPaused] = useState<SimEvent[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const events = paused ?? feed.events
  const run = feed.currentRun(tab)

  // A new array each time: the feed adds to its own in place.
  const inRun = useMemo(() => events.filter((event) => filters.run === 'all' || event.run === run), [events, version, filters.run, run])
  const sources = useMemo(() => {
    const counts = new Map<string, number>()
    inRun.forEach((event) => {
      if (event.kind !== 'sim.launch' && levelAtLeast(event.level, filters.level)) {
        counts.set(source(event.kind), (counts.get(source(event.kind)) ?? 0) + 1)
      }
    })
    // A chip stays while it is picked, so it can be unpicked.
    filters.sources.forEach((name) => counts.set(name, counts.get(name) ?? 0))
    return [...counts].sort(([a], [b]) => a.localeCompare(b))
  }, [inRun, filters.level, filters.sources])
  const rows = useMemo(() => fold(inRun.filter(matcher(filters))), [inRun, filters])
  const shownRow = rows.find((row) => row.key === selected) ?? null
  // The details show every event of the span, the ones the filters hide too (a request under "Info and up").
  const selectedRow = useMemo(() => {
    const span = shownRow?.first.span
    if (shownRow === null || span === undefined) {
      return shownRow
    }
    const all = inRun.filter((event) => event.span === span)
    return { ...shownRow, events: all, first: all[0] ?? shownRow.first, last: all.at(-1) ?? shownRow.last }
  }, [shownRow, inRun])

  const set = (change: Partial<Filters>) => setFilters((current) => ({ ...current, ...change }))
  const toggleSource = (name: string) =>
    set({ sources: filters.sources.includes(name) ? filters.sources.filter((other) => other !== name) : [...filters.sources, name] })

  return (
    <section className="ws-log" style={{ width }} aria-label="Log">
      <ResizeEdge width={width} onResize={onResize} />
      <header className="ws-log-bar">
        <input
          className="ws-log-search"
          type="search"
          placeholder="Filter"
          aria-label="Filter the log"
          value={filters.text}
          onChange={(event) => set({ text: event.target.value })}
        />
        <select className="ws-select ws-log-select" aria-label="Lowest level" value={filters.level} onChange={(event) => set({ level: event.target.value as Level })}>
          {LEVELS.map((level) => (
            <option key={level} value={level}>
              {level === 'debug' ? 'All levels' : `${level[0].toUpperCase()}${level.slice(1)} and up`}
            </option>
          ))}
        </select>
        <select className="ws-select ws-log-select" aria-label="Run" value={filters.run} onChange={(event) => set({ run: event.target.value as Filters['run'] })}>
          <option value="this">This run</option>
          <option value="all">All runs</option>
        </select>
        <select className="ws-select ws-log-select" aria-label="Caused by" value={filters.actor} onChange={(event) => set({ actor: event.target.value as Filters['actor'] })}>
          <option value="any">Anyone</option>
          {ACTORS.map((actor) => (
            <option key={actor} value={actor}>
              {ACTOR_LABELS[actor]}
            </option>
          ))}
        </select>
        <div className="ws-log-sources" role="group" aria-label="Sources">
          {sources.map(([name, count]) => (
            <button
              key={name}
              type="button"
              className="ws-log-chip"
              aria-pressed={filters.sources.includes(name)}
              onClick={() => toggleSource(name)}
            >
              {name} <span className="ws-log-chip-count">{count}</span>
            </button>
          ))}
        </div>
        <div className="ws-log-actions">
          <CopyButton label="Copy as CLI command" icon={<TerminalIcon size={15} />} text={() => cliCommand(filters)} />
          <BarButton label={paused === null ? 'Pause' : 'Resume'} pressed={paused !== null} onClick={() => setPaused(paused === null ? [...feed.events] : null)}>
            {paused === null ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
          </BarButton>
          <BarButton
            label="Clear the log"
            onClick={() => {
              setSelected(null)
              setPaused(null)
              void feed.clear()
            }}
          >
            <TrashIcon size={15} />
          </BarButton>
          <BarButton label="Hide log" onClick={onClose}>
            <XIcon size={15} />
          </BarButton>
        </div>
      </header>
      <div className="ws-log-body">
        <LogRows
          rows={rows}
          selected={selectedRow === null ? null : selected}
          onSelect={(key) => setSelected(key === selected ? null : key)}
          empty={emptyText(feed, inRun.length)}
          detail={selectedRow !== null && <LogDetail row={selectedRow} onClose={() => setSelected(null)} />}
        />
      </div>
    </section>
  )
}

const ACTOR_LABELS: Record<Actor, string> = { app: 'The app', user: 'You', cli: 'The CLI', system: 'The simulator' }

function emptyText(feed: LogFeed, inRun: number): string {
  if (!feed.connected && feed.events.length === 0) {
    return 'Connecting to the dev server…'
  }
  return inRun === 0 ? 'Nothing logged yet.' : 'Nothing matches the filters.'
}

function matcher(filters: Filters): (event: SimEvent) => boolean {
  const text = filters.text.trim().toLowerCase()
  return (event) =>
    (event.kind === 'sim.launch' || levelAtLeast(event.level, filters.level)) &&
    (filters.actor === 'any' || event.actor === filters.actor) &&
    (filters.sources.length === 0 || filters.sources.includes(source(event.kind))) &&
    (text === '' ||
      event.kind.toLowerCase().includes(text) ||
      event.summary.toLowerCase().includes(text) ||
      (event.data !== undefined && JSON.stringify(event.data).toLowerCase().includes(text)))
}

/** Events in rows: each span's events folded into the row of its first, shown with its latest summary. */
function fold(events: SimEvent[]): Row[] {
  const rows: Row[] = []
  const bySpan = new Map<string, Row>()
  for (const event of events) {
    const existing = event.span === undefined ? undefined : bySpan.get(event.span)
    if (existing !== undefined) {
      existing.events.push(event)
      existing.last = event
      if (levelAtLeast(event.level, existing.level)) {
        existing.level = event.level
      }
      continue
    }
    const row: Row = { key: event.span ?? `#${event.id}`, first: event, last: event, events: [event], level: event.level }
    rows.push(row)
    if (event.span !== undefined) {
      bySpan.set(event.span, row)
    }
  }
  return rows
}

/** The filters as a `web-sim logs` command. */
function cliCommand(filters: Filters): string {
  const parts = ['web-sim logs', ...filters.sources]
  if (filters.level !== (filters.sources.length > 0 ? 'debug' : 'info')) {
    parts.push(`--level ${filters.level}`)
  }
  if (filters.run === 'this') {
    parts.push('--run current')
  }
  if (filters.actor !== 'any') {
    parts.push(`--actor ${filters.actor}`)
  }
  if (filters.text.trim() !== '') {
    parts.push(`--text '${filters.text.trim().replace(/'/g, `'\\''`)}'`)
  }
  return parts.join(' ')
}

function clock(time: number): string {
  const date = new Date(time)
  const pad = (value: number, size = 2) => String(value).padStart(size, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
}

/**
 * The rows, drawn only where they show; it follows the newest row while scrolled to the bottom. The selected row's
 * details open under it, pushing the rows after it down.
 */
function LogRows({
  rows,
  selected,
  onSelect,
  empty,
  detail,
}: {
  rows: Row[]
  selected: string | null
  onSelect: (key: string) => void
  empty: string
  detail: React.ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)
  const detailRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 0 })
  const [following, setFollowing] = useState(true)
  const [detailHeight, setDetailHeight] = useState(0)
  const open = selected === null ? -1 : rows.findIndex((row) => row.key === selected)
  const extra = open === -1 ? 0 : detailHeight

  useLayoutEffect(() => {
    const element = scroller.current
    if (element === null) {
      return
    }
    const observer = new ResizeObserver(() => setView({ top: element.scrollTop, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const element = scroller.current
    if (element !== null && following) {
      element.scrollTop = element.scrollHeight
      setView({ top: element.scrollTop, height: element.clientHeight })
    }
  }, [rows, following])

  // The details' height, measured as they open and whenever they change (a request's response arriving).
  useLayoutEffect(() => {
    const element = detailRef.current
    if (element === null) {
      return
    }
    setDetailHeight(element.offsetHeight)
    const observer = new ResizeObserver(() => setDetailHeight(element.offsetHeight))
    observer.observe(element)
    return () => observer.disconnect()
  }, [open === -1])

  // Opening a row's details scrolls them into view, as much of them as fits under the row.
  useLayoutEffect(() => {
    const element = scroller.current
    const details = detailRef.current
    if (element === null || details === null || open === -1) {
      return
    }
    const rowTop = open * ROW_HEIGHT
    const bottom = rowTop + ROW_HEIGHT + details.offsetHeight
    if (bottom > element.scrollTop + element.clientHeight) {
      element.scrollTop = Math.min(rowTop, bottom - element.clientHeight)
    } else if (rowTop < element.scrollTop) {
      element.scrollTop = rowTop
    }
    setView({ top: element.scrollTop, height: element.clientHeight })
  }, [selected])

  if (rows.length === 0) {
    return (
      <div className="ws-log-rows" ref={scroller}>
        <p className="ws-log-empty">{empty}</p>
      </div>
    )
  }
  const top = (index: number) => index * ROW_HEIGHT + (open !== -1 && index > open ? extra : 0)
  const indexAt = (y: number) => {
    if (open === -1 || y < (open + 1) * ROW_HEIGHT) {
      return Math.floor(y / ROW_HEIGHT)
    }
    return y < (open + 1) * ROW_HEIGHT + extra ? open : Math.floor((y - extra) / ROW_HEIGHT)
  }
  const start = Math.max(0, indexAt(view.top) - OVERSCAN)
  const end = Math.min(rows.length, indexAt(view.top + view.height) + 1 + OVERSCAN)
  const shown = rows.slice(start, end).map((row, index) => ({ row, index: start + index }))
  if (open !== -1 && (open < start || open >= end)) {
    shown.push({ row: rows[open], index: open })
  }
  return (
    <div className="ws-log-rows-wrap">
      <div
        className="ws-log-rows"
        ref={scroller}
        role="list"
        onScroll={(event) => {
          const element = event.currentTarget
          setView({ top: element.scrollTop, height: element.clientHeight })
          setFollowing(element.scrollTop + element.clientHeight >= element.scrollHeight - ROW_HEIGHT / 2)
        }}
      >
        <div style={{ height: rows.length * ROW_HEIGHT + extra, position: 'relative' }}>
          {shown.map(({ row, index }) => (
            <LogRow key={row.key} row={row} top={top(index)} selected={row.key === selected} onSelect={onSelect} />
          ))}
          {open !== -1 && (
            <div className="ws-log-inline" ref={detailRef} style={{ top: (open + 1) * ROW_HEIGHT }}>
              {detail}
            </div>
          )}
        </div>
      </div>
      {!following && (
        <button type="button" className="ws-log-jump" onClick={() => setFollowing(true)}>
          <ArrowDownIcon size={13} /> Newest
        </button>
      )}
    </div>
  )
}

function LogRow({ row, top, selected, onSelect }: { row: Row; top: number; selected: boolean; onSelect: (key: string) => void }) {
  const { first, last } = row
  if (first.kind === 'sim.launch') {
    return (
      <div className="ws-log-launch" role="listitem" style={{ top, height: ROW_HEIGHT }}>
        <span>Run {first.run}</span>
        <span className="ws-log-launch-text">{first.summary}</span>
        <span className="ws-log-time">{clock(first.time)}</span>
      </div>
    )
  }
  const pending = first.kind === 'network.request' && row.events.length === 1
  const SourceIcon = SOURCE_ICONS[source(last.kind)] ?? DotOutlineIcon
  return (
    <button
      type="button"
      role="listitem"
      className={`ws-log-row ws-log-${row.level}`}
      aria-current={selected}
      style={{ top, height: ROW_HEIGHT }}
      onClick={() => onSelect(row.key)}
      data-tooltip={`${last.kind}\n${last.summary.length > TOOLTIP_SUMMARY ? `${last.summary.slice(0, TOOLTIP_SUMMARY)}…` : last.summary}`}
    >
      <span className="ws-log-time">{clock(first.time)}</span>
      <span className="ws-log-kind" aria-label={last.kind}>
        <SourceIcon size={14} />
      </span>
      <span className="ws-log-summary">
        {last.summary}
        {pending && <span className="ws-log-pending"> pending</span>}
      </span>
      {row.events.length > 1 && <span className="ws-log-count">{row.events.length}</span>}
      {first.actor !== 'app' && <span className={`ws-log-actor ws-log-actor-${first.actor}`}>{first.actor}</span>}
    </button>
  )
}

function LogDetail({ row, onClose }: { row: Row; onClose: () => void }) {
  return (
    <aside className="ws-log-detail" aria-label="Event details">
      <header className="ws-log-detail-head">
        <span>{row.events.length === 1 ? row.first.kind : `${row.events.length} events`}</span>
        <CopyButton label="Copy as JSON" icon={<CopyIcon size={14} />} text={() => (row.events.length === 1 ? JSON.stringify(row.first, null, 2) : JSON.stringify(row.events, null, 2))} />
        <BarButton label="Close details" onClick={onClose}>
          <XIcon size={14} />
        </BarButton>
      </header>
      <div className="ws-log-detail-body">
        {row.events.map((event) => (
          <div key={event.id} className="ws-log-event">
            <div className="ws-log-event-head">
              <strong>{event.kind}</strong>
              <span className="ws-log-time">{clock(event.time)}</span>
            </div>
            <p className="ws-log-event-summary">{event.summary}</p>
            <dl className="ws-log-facts">
              <dt>Level</dt>
              <dd>{event.level}</dd>
              <dt>By</dt>
              <dd>{ACTOR_LABELS[event.actor]}</dd>
              <dt>Run</dt>
              <dd>
                {event.run}
                {event.tab === '' ? '' : `, tab ${event.tab}`}
              </dd>
              {event.span !== undefined && (
                <>
                  <dt>Span</dt>
                  <dd>{event.span}</dd>
                </>
              )}
              {event.cause !== undefined && (
                <>
                  <dt>Cause</dt>
                  <dd>{event.cause}</dd>
                </>
              )}
              <dt>Id</dt>
              <dd>{event.id}</dd>
            </dl>
            {event.data !== undefined && <pre className="ws-log-data">{JSON.stringify(event.data, null, 2)}</pre>}
          </div>
        ))}
      </div>
    </aside>
  )
}

function BarButton({ label, onClick, pressed, children }: { label: string; onClick: () => void; pressed?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" className="ws-icon-button ws-log-icon" onClick={onClick} data-tooltip={label} aria-label={label} aria-pressed={pressed}>
      {children}
    </button>
  )
}

function CopyButton({ label, icon, text }: { label: string; icon: React.ReactNode; text: () => string }) {
  const [copied, setCopied] = useState(false)
  return (
    <BarButton
      label={copied ? 'Copied' : label}
      onClick={() => {
        void navigator.clipboard.writeText(text()).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1200)
        })
      }}
    >
      {copied ? <CheckIcon size={15} /> : icon}
    </BarButton>
  )
}

/** The column's right edge, dragged to resize it. */
function ResizeEdge({ width, onResize }: { width: number; onResize: (width: number) => void }) {
  return (
    <div
      className="ws-log-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the log"
      onPointerDown={(event) => {
        event.preventDefault()
        const startX = event.clientX
        const target = event.currentTarget
        target.setPointerCapture(event.pointerId)
        target.dataset.dragging = ''
        const move = (moved: PointerEvent) => onResize(width + moved.clientX - startX)
        const up = () => {
          delete target.dataset.dragging
          target.removeEventListener('pointermove', move)
          target.removeEventListener('pointerup', up)
          target.removeEventListener('pointercancel', up)
        }
        target.addEventListener('pointermove', move)
        target.addEventListener('pointerup', up)
        target.addEventListener('pointercancel', up)
      }}
    />
  )
}
